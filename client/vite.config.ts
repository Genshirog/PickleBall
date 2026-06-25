import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://localhost:9000',
      '/ws':  { target: 'ws://localhost:9000', ws: true },
    },
  },
  build: {
    outDir: '../../dist/client',  // ← one extra ../
    emptyOutDir: true,
  },
});