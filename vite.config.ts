import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, like the original — so the tool (and the
// PowerPoint export) keeps working with no connection.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
});
