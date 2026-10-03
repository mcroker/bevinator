import { defineConfig } from 'vite';

// The Chrome extension: one content script (IIFE — content scripts can't be
// ES modules) plus manifest.json, into dist-ext/ for "Load unpacked".
export default defineConfig({
  publicDir: 'src/ext/public',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'dist-ext',
    emptyOutDir: true,
    lib: {
      entry: 'src/ext/content.ts',
      formats: ['iife'],
      name: 'LiveTagVeo',
      fileName: () => 'content.js',
    },
  },
});
