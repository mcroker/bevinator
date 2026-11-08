import { resolve } from 'node:path';
import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

// The StreamDock plugin (streamdock/plugin.ts): one CommonJS file for
// StreamDock's own Node 20, with ws bundled in, so the plugin folder needs
// no node_modules. Its package.json says commonjs (this repo's is a module).
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: resolve(__dirname, 'streamdock/plugin.ts'),
    outDir: resolve(__dirname, 'streamdock/com.twrfc.livetag.sdPlugin/plugin'),
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: {
      // Node's own modules, and ws's optional native speed-ups (it does without).
      external: ['bufferutil', 'utf-8-validate', ...builtinModules, ...builtinModules.map(m => 'node:'+m)],
      output: { format: 'cjs', entryFileNames: 'index.js' },
    },
  },
});
