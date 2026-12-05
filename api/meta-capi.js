// Vercel serverless function: forwards site events to the Meta Conversions API.
//
// Needs these environment variables in Vercel (Project → Settings → Environment Variables):
//   META_CAPI_ACCESS_TOKEN  (required) – from Events Manager → your Pixel → Settings → Conversions API → Generate access token
//   META_PIXEL_ID           (optional) – defaults to the ID in src/metaPixelConfig.json
//   META_TEST_EVENT_CODE    (optional) – only while testing in Events Manager → Test events; remove afterwards
//
// The access token must never be put in the code: this repository is public.

const metaPixelConfig = require('../src/metaPixelConfig.json');

const GRAPH_API_VERSION = 'v25.0';
const ALLOWED_EVENTS = new Set(['PageView', 'ViewContent', 'Contact']);
const ALLOWED_HOSTS = new Set(['www.appliancehouse.com', 'appliancehouse.com']);

const readBody = (req) => {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { return null; }
  }
  return null;
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const pixelId = process.env.META_PIXEL_ID || metaPixelConfig.pixelId;
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN;
  if (!pixelId || !accessToken) {
    // Not configured yet: accept quietly so the site keeps working
    return res.status(204).end();
  }

  const body = readBody(req);
  if (!body || !ALLOWED_EVENTS.has(body.event_name) || !body.event_id) {
    return res.status(400).json({ error: 'Invalid event' });
  }

  // Only accept events coming from our own pages
  let sourceUrl;
  try {
    sourceUrl = new URL(body.event_source_url);
  } catch (e) {
    return res.status(400).json({ error: 'Invalid source URL' });
  }
  if (!ALLOWED_HOSTS.has(sourceUrl.hostname)) {
    return res.status(204).end(); // preview deployments / local testing: ignore
  }

  const forwardedFor = req.headers['x-forwarded-for'] || '';
  const clientIp = forwardedFor.split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || undefined;

  const userData = {
    client_ip_address: clientIp,
    client_user_agent: req.headers['user-agent'] || undefined
  };
  if (typeof body.fbp === 'string') userData.fbp = body.fbp;
  if (typeof body.fbc === 'string') userData.fbc = body.fbc;

  const event = {
    event_name: body.event_name,
    event_time: Math.floor(Date.now() / 1000),
    event_id: String(body.event_id).slice(0, 100),
    event_source_url: sourceUrl.toString(),
    action_source: 'website',
    user_data: userData
  };
  if (body.custom_data && typeof body.custom_data === 'object') {
    event.custom_data = body.custom_data;
  }

  const payload = { data: [event] };
  if (process.env.META_TEST_EVENT_CODE) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE;
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('Meta CAPI error', response.status, JSON.stringify(result));
      return res.status(502).json({ error: 'Meta rejected the event' });
    }
    return res.status(200).json({ received: result.events_received || 0 });
  } catch (err) {
    console.error('Meta CAPI request failed', err);
    return res.status(502).json({ error: 'Could not reach Meta' });
  }
};
