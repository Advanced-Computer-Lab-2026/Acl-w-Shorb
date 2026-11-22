/** @type {import('tailwindcss').Config} */
export default {
  content: {
    relative: true,
    files: [
      "./index.html",
      "./src/**/*.{js,ts,jsx,tsx}",
    ],
  },
  theme: {
    extend: {
      // Navy colourway (Nov 2026). The whole app uses `indigo-*` classes, so the indigo scale is remapped
      // here once: 50-400 are soft navy tints (backgrounds, pills, focus rings), 600 is the sidebar navy used
      // for buttons, links and headers, 700 is its hover, 800-950 are the sidebar surfaces.
      // 500 is the lighter navy-blue that marks the active sidebar item on the navy rail.
      // `canvas` is the light blue-grey page background.
      colors: {
        indigo: {
          50: '#eef0fa',
          100: '#dde1f4',
          200: '#c3c9eb',
          300: '#9aa3db',
          400: '#6a75c4',
          500: '#3f4aa6',
          600: '#121752',
          700: '#0d1140',
          800: '#1c2266',
          900: '#121752',
          950: '#0a0d2e',
        },
        canvas: '#f2f6fb',
        // Academic palette shared with the wallet / academic-history redesign (Basic-UI branch):
        ink: '#20272e',     // main text
        muted: '#53606a',   // secondary text (labels, hints)
        rule: '#dddcd7',    // thin warm dividing lines
        maroon: '#8f2732',  // errors (a deep red, calmer than bright red)
      },
      // Headings use a scholarly serif (loaded in index.html); body text stays the sans stack.
      fontFamily: {
        serif: ['"Source Serif 4"', 'Georgia', 'serif'],
      },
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
