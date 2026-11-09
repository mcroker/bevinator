import { defineConfig } from 'vitest/config';

// Tests run the app's logic standalone (no browser, Veo or Firebase),
// outside the browser builds: vite.config.ts's single-file plugin isn't
// wanted here. happy-dom gives the page the simulated Veo is built in.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
  },
});
