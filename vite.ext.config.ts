import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';

// manifest.json, with the version from package.json, so the extension and
// the badge in the panel never disagree.
function manifest(): Plugin {
  return {
    name: 'livetag-manifest',
    buildStart(){ this.addWatchFile('src/ext/manifest.json'); },
    generateBundle(){
      const m = JSON.parse(readFileSync('src/ext/manifest.json', 'utf8'));
      m.version = version;
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(m, null, 2) + '\n' });
    },
  };
}

// The Chrome extension: one content script (IIFE — content scripts can't be
// ES modules) plus manifest.json, into dist-ext/ for "Load unpacked".
export default defineConfig({
  plugins: [react(), manifest()],
  publicDir: false,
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
