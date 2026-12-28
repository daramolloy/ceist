import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Multi-page app: / (landing), /host and /watch (ticket A), /play (ticket B).
// In dev, /api (HTTP + WebSockets) is proxied to `wrangler dev` on 5311.
export default defineConfig({
  publicDir: 'public',
  server: {
    port: 5310,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:5311', ws: true, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        host: resolve(import.meta.dirname, 'host/index.html'),
        play: resolve(import.meta.dirname, 'play/index.html'),
        watch: resolve(import.meta.dirname, 'watch/index.html'),
      },
    },
  },
});
