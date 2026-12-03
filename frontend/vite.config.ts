import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { iifePlugin } from './build/iifePlugin';

export default defineConfig({
  plugins: [iifePlugin(), react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8001',
        changeOrigin: true,
        // SSE connections (pip install, run output) can take many minutes;
        // disable the default 2-minute http-proxy timeout so they aren't cut off.
        timeout: 0,
        proxyTimeout: 0,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
