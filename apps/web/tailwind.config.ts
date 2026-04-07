import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#09111f',
        paper: '#f7f3e8',
        tide: '#9fe5d7',
        ember: '#ff8b6b',
        signal: '#efff7d',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 20px 80px rgba(159, 229, 215, 0.15)',
      },
    },
  },
  plugins: [],
} satisfies Config;
