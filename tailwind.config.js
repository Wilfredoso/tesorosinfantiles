/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FFFBF2',
        ink: '#2E2A26',
        coral: {
          50: '#FFF3EC',
          100: '#FFE2D0',
          300: '#FBB98A',
          400: '#F79A5C',
          500: '#F4884A',
          600: '#DE6E30',
          700: '#B85526',
        },
        sun: {
          100: '#FFF3D2',
          300: '#FFDD8A',
          400: '#FFCE60',
          500: '#FFC94A',
          600: '#E8AC1F',
        },
        sky: {
          100: '#E3F5FC',
          300: '#A6DFF2',
          400: '#83D0EA',
          500: '#6EC6E8',
          600: '#3FA6CC',
        },
        mint: {
          100: '#E1F7EE',
          300: '#9BE3C8',
          400: '#7AD7B4',
          500: '#5FCBA0',
          600: '#3FAB81',
        },
        navy: {
          500: '#1F3A5F',
          600: '#182E4B',
        },
      },
      fontFamily: {
        display: ['"Fredoka"', 'sans-serif'],
        body: ['"Nunito"', 'sans-serif'],
      },
      borderRadius: {
        blob: '42% 58% 65% 35% / 45% 40% 60% 55%',
      },
    },
  },
  plugins: [],
}
