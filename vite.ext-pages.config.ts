import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The extension's own pages, beside content.js in dist-ext/: the detached
// panel (panel.html) and the service worker that opens it. ES modules,
// which extension pages can load. Run after vite.ext.config.ts.
export default defineConfig({
  plugins: [react()],
  root: 'src/ext',
  base: './',
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: resolve(__dirname, 'dist-ext'),
    emptyOutDir: false,
    rollupOptions: {
      input: { panel: resolve(__dirname, 'src/ext/panel.html'), background: resolve(__dirname, 'src/ext/background.ts') },
      output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' },
    },
  },
});
