/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#F0F4FA',
          100: '#DAE4F4',
          200: '#B5C9E9',
          300: '#84A5D9',
          400: '#4F7CC4',
          500: '#2A59A8',
          600: '#1E3A8A',
          700: '#162D6E',
          800: '#0F2744',
          900: '#0A192F',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
