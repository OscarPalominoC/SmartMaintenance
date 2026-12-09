/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        "primary": "#004ac6",
        "on-primary": "#ffffff",
        "primary-container": "#2563eb",
        "on-primary-container": "#eeefff",
        "primary-dark": "#1E40AF",
        "secondary": "rgb(var(--c-secondary) / <alpha-value>)",
        "on-secondary": "#ffffff",
        "secondary-container": "#d0e1fb",
        "on-secondary-container": "#54647a",
        "surface": "rgb(var(--c-surface) / <alpha-value>)",
        "on-surface": "rgb(var(--c-on-surface) / <alpha-value>)",
        "surface-variant": "rgb(var(--c-surface-variant) / <alpha-value>)",
        "on-surface-variant": "rgb(var(--c-on-surface-variant) / <alpha-value>)",
        "surface-container-lowest": "rgb(var(--c-surface-container-lowest) / <alpha-value>)",
        "surface-container-low": "rgb(var(--c-surface-container-low) / <alpha-value>)",
        "surface-container": "rgb(var(--c-surface-container) / <alpha-value>)",
        "surface-container-high": "rgb(var(--c-surface-container-high) / <alpha-value>)",
        "surface-container-highest": "rgb(var(--c-surface-container-highest) / <alpha-value>)",
        "bg-light": "rgb(var(--c-bg-light) / <alpha-value>)",
        "bg-dark": "#0F172A",
        "sidebar-dark": "#111827",
        "card-dark": "#1E293B",
        "border-light": "rgb(var(--c-border-light) / <alpha-value>)",
        "border-dark": "#334155",
        "outline": "rgb(var(--c-outline) / <alpha-value>)",
        "outline-variant": "#c3c6d7",
        "success": "#22C55E",
        "warning": "#F59E0B",
        "danger": "#EF4444",
        "error": "#ba1a1a",
        "info": "#06B6D4",
        "overdue": "#991B1B",
        // Blanco hueso: texto claro sobre fondos oscuros (nunca blanco puro).
        bone: {
          DEFAULT: '#F2EEE4',
          200: '#E4DFD3',
          300: '#D3CEC1',
          400: '#B6B1A5',
          500: '#9C978C',
        },
        brand: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          300: '#93C5FD',
          400: '#60A5FA',
          500: '#2563EB',
          600: '#1D4ED8',
          700: '#1E40AF',
          800: '#1E3A8A',
          900: '#172554',
        },
        slate: {
          850: '#151F32',
          900: '#0F172A',
          950: '#020617',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
      },
      borderRadius: {
        'card': '12px',
      },
      boxShadow: {
        'soft': '0px 1px 3px rgba(0,0,0,0.05), 0px 4px 6px rgba(0,0,0,0.02)',
        'modal': '0px 10px 15px rgba(0,0,0,0.1)'
      }
    },
  },
  plugins: [],
}
