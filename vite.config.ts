import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, like the original — so the tool (and the
// PowerPoint export) keeps working with no connection.
export default defineConfig({
  plugins: [viteSingleFile()],
});
