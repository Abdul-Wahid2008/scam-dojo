import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  root: 'client',
  base: mode === 'online' ? './' : '/',
  plugins: [react()],
  build: { outDir: mode === 'preview' ? '../dist/preview' : mode === 'online' ? '../dist/online' : '../dist/web', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://127.0.0.1:8080', '/call': { target: 'ws://127.0.0.1:8080', ws: true, changeOrigin: false } } },
}));
