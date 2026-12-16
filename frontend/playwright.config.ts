import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.AUTH_RECOVERY_TEST_PORT ?? 3100);
const realStackURL = process.env.TASK212_REAL_STACK_URL;
const baseURL = realStackURL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: realStackURL
    ? undefined
    : {
        command: 'node test/e2e/server.mjs',
        url: `${baseURL}/en/about`,
        reuseExistingServer: false,
        env: { AUTH_RECOVERY_TEST_PORT: String(port) },
      },
});
