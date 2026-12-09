import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Public sub-path for reverse-proxy deployments (e.g. /smartmaintenance/). Root by default.
const base = process.env.PUBLIC_BASE_PATH || '/';

// https://vitejs.dev/config/
export default defineConfig({
  base,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    open: true,
    proxy: {
      // The SPA calls `${base}api/v1`; the local backend always serves /api/v1.
      [`${base}api`]: {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(new RegExp(`^${base}api`), '/api'),
      },
    },
  },
});
