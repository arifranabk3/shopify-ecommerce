/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#F7F7F3',
        surface: '#FFFFFF',
        sidebar: '#252923',
        text: '#252923',
        muted: '#747A70',
        primary: '#899681',
        border: '#E5E7DF',
        warning: '#D69B43',
        danger: '#C65A52',
      },
      borderRadius: {
        card: '12px',
      }
    },
  },
  plugins: [],
}
