import { defineConfig } from '@playwright/test';

const base = process.env.STATIC_TEST_BASE ?? '';
const port = process.env.STATIC_TEST_PORT ?? '3219';
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: `http://127.0.0.1:${port}${base}/`,
    browserName: 'chromium',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: {
    command: 'node scripts/serve-static.mjs',
    url: `http://127.0.0.1:${port}${base}/`,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
