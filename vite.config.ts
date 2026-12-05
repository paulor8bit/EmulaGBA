import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Static hosts like Surge serve 200.html for unknown routes, so the OAuth
 * callback (/auth/callback) loads the app instead of a 404.
 */
const spaFallback = (): Plugin => ({
  name: 'spa-fallback',
  apply: 'build',
  closeBundle() {
    const dist = path.resolve(__dirname, 'dist');
    fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '200.html'));
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), spaFallback()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    port: 3000,
    // HMR can be disabled (e.g. in AI Studio) with DISABLE_HMR=true.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
