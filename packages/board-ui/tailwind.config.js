/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        agent: '#f97316',
        human: '#3b82f6',
      },
    },
  },
  plugins: [],
}
