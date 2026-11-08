import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, from when the tool ran offline. It's hosted
// on Firebase now, where one file is harmless.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
});
