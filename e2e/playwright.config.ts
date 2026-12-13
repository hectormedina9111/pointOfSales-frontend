import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the point of sale (stage 2, phase 3): a real browser uses this web against the whole system,
 * started by scripts/run-e2e.sh with the backend's docker compose: a central node and two stores, each with its
 * database and its web, on clean databases.
 *
 * The tests share that one stack and build on each other (the administrator's first login comes first), so they run
 * one at a time. Each failure keeps its trace, video and screenshot in test-results/ and in the HTML report.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    locale: 'es-HN',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // E2E-01 runs first: the other tests sign in with the password the administrator chooses here.
      name: 'first-login',
      testMatch: /e2e-01-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // The two stores are approved through the central API before the tests that use them.
      name: 'stores',
      testMatch: /setup\/stores\.setup\.ts/,
      dependencies: ['first-login'],
    },
    {
      name: 'chromium',
      testMatch: /e2e-\d+-.*\.spec\.ts/,
      testIgnore: /e2e-01-.*\.spec\.ts/,
      dependencies: ['stores'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
