/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        'nav': '1160px', // Custom breakpoint for navigation
        'navfull': '1440px', // Wide enough to show the logo text next to the full menu
      },
    },
  },
  plugins: [],
}
