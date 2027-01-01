/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Cormorant Garamond"', '"Noto Serif TC"', 'Georgia', 'serif'],
        sans: [
          '"Inter"',
          '"Noto Sans TC"',
          '"PingFang TC"',
          '"Microsoft JhengHei UI"',
          'system-ui',
          'sans-serif',
        ],
        display: [
          '"Inter"',
          '"Noto Sans TC"',
          '"PingFang TC"',
          '"Microsoft JhengHei UI"',
          'system-ui',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
