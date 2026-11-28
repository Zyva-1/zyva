import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#04061a',
        panel: '#0a0f30',
        panel2: '#121a45',
        line: '#1f2a5e',
        muted: '#8f9ac9',
        brand: '#a3b5ff',
        up: '#22c55e',
        down: '#ef4444',
      },
      fontFamily: { sans: ['Urbanist', 'Inter', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
export default config;
