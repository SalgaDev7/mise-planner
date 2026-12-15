// End-to-end tests on Vite's dev server, with TensorPass's gateway played (e2e/playedGateway.ts), so the real AI
// Connect client, tool loop and approval cards run with only the model's answers scripted. The site key is a test
// value the played gateway accepts; it is public by design and reaches no real service.

import { defineConfig } from '@playwright/test';

const PORT = 4625;

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  outputDir: './test-results',
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: `vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: { VITE_TENSORPASS_SITE_KEY: 'tpk_e2eSiteKeyOfMise00000000' },
  },
});
