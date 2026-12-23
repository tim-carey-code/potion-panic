import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const system = '/usr/bin/chromium';

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:5317',
    viewport: { width: 960, height: 540 },
    launchOptions: existsSync(system) ? { executablePath: system } : {},
  },
  webServer: { command: 'npx vite --port 5317 --strictPort', url: 'http://localhost:5317', reuseExistingServer: process.env.PW_REUSE === '1' },
});
