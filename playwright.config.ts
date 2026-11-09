import { defineConfig, devices } from '@playwright/test';

/* UI tests against the dev harness (/harness.html: the extension's panel
   on a fake video source, no Veo, no sign-in), as `npm run e2e`. Vite's
   dev server is started on its own port, or the one already running on it
   is used. The web build (behind Google sign-in) and Veo stay manual. */
const PORT = 5199;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', {open: 'never'}]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: {width: 1400, height: 900},
    trace: 'on-first-retry',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome'], viewport: {width: 1400, height: 900}}}],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/harness.html`,
    reuseExistingServer: true,
  },
});
