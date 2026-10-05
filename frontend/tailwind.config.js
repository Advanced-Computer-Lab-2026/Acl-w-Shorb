/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Pop-up animations: animate-fade-in (backdrop), animate-pop-in (box), animate-step-in (content change)
      keyframes: {
        'auth-in': {
          from: { opacity: '0', transform: 'translateX(-16px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': {
          from: { opacity: '0', transform: 'translateY(12px) scale(0.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'step-in': {
          from: { opacity: '0', transform: 'translateX(12px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
      },
      animation: {
        'auth-in': 'auth-in 250ms ease-out',
        'fade-in': 'fade-in 200ms ease-out',
        'pop-in': 'pop-in 250ms ease-out',
        'step-in': 'step-in 250ms ease-out',
      },
    },
  },
  plugins: [],
}
