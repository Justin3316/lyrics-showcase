/** @type {import('tailwindcss').Config} */
const unifiedSans = [
  '"Plus Jakarta Sans"',
  '"Noto Sans TC"',
  '"PingFang TC"',
  '"Microsoft JhengHei UI"',
  '"Microsoft JhengHei"',
  'system-ui',
  'sans-serif',
];

export default {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: unifiedSans,
        display: unifiedSans,
        mono: unifiedSans,
      },
    },
  },
  plugins: [],
};
