/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./apps/web/index.html",
    "./apps/web/src/**/*.{js,ts,jsx,tsx}",
    "../../packages/shared/**/*.{js,ts,jsx,tsx}",
    "./packages/shared/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        app: 'var(--bg-app)',
        'bg-app': 'var(--bg-app)',
        surface: 'var(--bg-surface)',
        'bg-surface': 'var(--bg-surface)',
        'surface-raised': 'var(--bg-surface-raised)',
        'bg-surface-raised': 'var(--bg-surface-raised)',
        'text-main': 'var(--text-primary)',
        'text-muted': 'var(--text-secondary)',
        border: 'var(--border-main)',
        accent: 'var(--accent-primary)',
        'accent-main': 'var(--accent-primary)',
        'accent-soft': 'var(--accent-soft)',
        success: 'var(--color-success)',
        error: 'var(--color-error)',
        warning: 'var(--color-warning)',
        disabled: 'var(--color-disabled)',
        'near-black': '#171214',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Devanagari', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['Baloo 2', 'Noto Sans Devanagari', 'cursive', 'sans-serif'],
      },
      borderRadius: {
        none: 'var(--radius-0)',
        sm: 'var(--radius-4)',
        DEFAULT: 'var(--radius-8)',
        md: 'var(--radius-12)',
        lg: 'var(--radius-16)',
        xl: 'var(--radius-24)',
        '2xl': 'var(--radius-32)',
        full: 'var(--radius-full)',
      },
      boxShadow: {
        subtle: 'var(--elevation-subtle)',
      },
    },
  },
  plugins: [],
  safelist: ['animate-pulse'],
};
