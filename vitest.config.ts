import { defineConfig } from 'vitest/config';

// Tests run the app's logic standalone (no browser, Veo or Firebase),
// outside the browser builds: vite.config.ts's single-file plugin isn't
// wanted here. happy-dom gives the page the simulated Veo is built in.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    // The app's tests, and each sport's beside it (sports/<sport>/test).
    // Playwright's e2e/ isn't Vitest's.
    include: ['test/**/*.test.ts', 'src/sports/*/test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // Dev-only pages, and what only runs against Chrome or Firebase.
      exclude: ['src/**/test/**', 'src/dev/**', 'src/ext/background.ts', 'src/sync/firebase.ts'],
      reporter: ['text-summary', 'text', 'html'],
    },
  },
});
