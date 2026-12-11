/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Sampled from the official CBT Master Panel crest:
        // deep royal navy cap, electric-blue book, orange tassel.
        plum: {
          DEFAULT: '#0A1F5C',
          light: '#13357F',
          dark: '#06133A',
        },
        gold: {
          DEFAULT: '#FF8A00',
          light: '#FFA51F',
          dark: '#E0761F',
        },
        maroon: '#0A6BFF',
        lilac: '#EEF3FF',
        navy: '#0A1F5C',
        electric: '#0A6BFF',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
