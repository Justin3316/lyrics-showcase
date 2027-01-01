/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans TC',
          'PingFang TC',
          'Microsoft JhengHei',
          'system-ui',
          'sans-serif',
        ],
        display: [
          'Syne',
          'Inter',
          'Noto Sans TC',
          'Microsoft JhengHei',
          'system-ui',
          'sans-serif',
        ],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
