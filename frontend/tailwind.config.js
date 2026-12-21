import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'src/**/*.{js,ts,jsx,tsx}'),
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F6F8FA',
        chrome: '#FFFFFF',
        sidebar: '#FFFFFF',
        surface: {
          DEFAULT: '#FFFFFF',
          1: '#FFFFFF',
          2: '#F8FAFC',
          3: '#F1F5F9',
          active: '#F1F5F9',
        },
        hover: '#F8FAFC',
        well: '#FFFFFF',
        border: {
          DEFAULT: '#E2E8F0',
          subtle: '#E2E8F0',
          muted: '#CBD5E1',
          active: '#94A3B8',
        },
        ink: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
        brand: {
          DEFAULT: '#1D4ED8',
          hover: '#1E40AF',
          subtle: '#EFF6FF',
        },
        verdict: {
          safe: '#065F46',
          safeBg: '#ECFDF5',
          safeBorder: '#A7F3D0',
          warn: '#92400E',
          warnBg: '#FFFBEB',
          warnBorder: '#FDE68A',
          danger: '#991B1B',
          dangerBg: '#FEF2F2',
          dangerBorder: '#FECACA',
        },
        cyber: {
          bg: '#F6F8FA',
          surface: '#FFFFFF',
          card: '#FFFFFF',
          border: '#E2E8F0',
          accent: '#0F172A',
          glow: '#1E293B',
          success: '#065F46',
          warning: '#92400E',
          danger: '#991B1B',
        },
      },
      fontFamily: {
        heading: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', '-apple-system', '"Noto Sans Tamil"', '"Noto Sans Telugu"', '"Noto Sans Kannada"', '"Noto Sans Malayalam"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        'card': '0 1px 2px rgba(15, 23, 42, 0.04)',
        'card-hover': '0 2px 6px rgba(15, 23, 42, 0.06)',
        'focus-ring': '0 0 0 2px rgba(29, 78, 216, 0.16)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 180ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
}
