import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The Chrome extension: one content script (IIFE — content scripts can't be
// ES modules) plus manifest.json, into dist-ext/ for "Load unpacked".
export default defineConfig({
  plugins: [react()],
  publicDir: 'src/ext/public',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'dist-ext',
    emptyOutDir: false, // build:ext clears it; the pages build adds to it
    lib: {
      entry: 'src/ext/content.ts',
      formats: ['iife'],
      name: 'LiveTagVeo',
      fileName: () => 'content.js',
    },
  },
});
