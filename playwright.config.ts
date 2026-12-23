import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4318'
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL,
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
    viewport: { width: 1366, height: 900 },
  },
  webServer: {
    command: 'node server/index.ts --test-db',
    url: baseURL + '/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
