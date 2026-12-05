// Meta (Facebook) Pixel + Conversions API helper.
//
// Every event is sent twice with the same event ID:
//   1. from the browser through the Pixel (fbq)
//   2. from our server through /api/meta-capi (Conversions API)
// Meta matches the two by event ID and counts the event once.
//
// Nothing is sent until a Pixel ID is set in src/metaPixelConfig.json
// (or the REACT_APP_META_PIXEL_ID environment variable).

import metaPixelConfig from './metaPixelConfig.json';

const PIXEL_ID = process.env.REACT_APP_META_PIXEL_ID || metaPixelConfig.pixelId || '';
const CAPI_ENDPOINT = '/api/meta-capi';

let initialized = false;
let lastPageViewUrl = null;

const isEnabled = () => Boolean(PIXEL_ID) && typeof window !== 'undefined';

// Standard Meta Pixel base code, loaded once.
const init = () => {
  if (initialized || !isEnabled()) return;
  initialized = true;

  /* eslint-disable */
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */

  window.fbq('init', PIXEL_ID);
};

const newEventId = () => {
  if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const getCookie = (name) => {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
};

// Click ID from an ad click, used by Meta to match server events to the ad
const getFbc = () => {
  const cookie = getCookie('_fbc');
  if (cookie) return cookie;
  const fbclid = new URLSearchParams(window.location.search).get('fbclid');
  return fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined;
};

const sendToServer = (eventName, eventId, customData) => {
  const payload = JSON.stringify({
    event_name: eventName,
    event_id: eventId,
    event_source_url: window.location.href,
    custom_data: customData || undefined,
    fbp: getCookie('_fbp'),
    fbc: getFbc()
  });
  try {
    // keepalive lets the request finish even if the visitor taps a tel:/mailto: link
    fetch(CAPI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true
    }).catch(() => {});
  } catch (err) {
    // Tracking must never break the site
  }
};

const track = (eventName, customData) => {
  if (!isEnabled()) return;
  init();
  const eventId = newEventId();
  try {
    window.fbq('track', eventName, customData || {}, { eventID: eventId });
  } catch (err) {
    // ignore
  }
  sendToServer(eventName, eventId, customData);
};

// Called whenever the page/URL changes (the site is a single-page app)
export const trackPageView = () => {
  if (!isEnabled()) return;
  const url = window.location.pathname;
  if (url === lastPageViewUrl) return; // filter changes on the same page are not new page views
  if (url.startsWith('/admin')) return; // don't track the admin panel
  lastPageViewUrl = url;
  track('PageView');
};

export const trackViewContent = (product) => {
  if (!product) return;
  track('ViewContent', {
    content_ids: [String(product.id)],
    content_name: `${product.brand} ${product.modelNumber}`,
    content_category: product.category,
    content_type: 'product',
    value: Number(product.actualPrice) || 0,
    currency: 'USD'
  });
};

// method: 'phone' | 'email' | 'directions'
export const trackContact = (method, product) => {
  const data = { contact_method: method };
  if (product) {
    data.content_ids = [String(product.id)];
    data.content_name = `${product.brand} ${product.modelNumber}`;
    data.value = Number(product.actualPrice) || 0;
    data.currency = 'USD';
  }
  track('Contact', data);
};
