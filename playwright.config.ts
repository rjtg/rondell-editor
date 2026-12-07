import { defineConfig, devices } from '@playwright/test'

const basePath = '/rondell-editor/'
const origin = 'http://127.0.0.1:43981'

export default defineConfig({
  testDir: './e2e',
  use: { ...devices['Desktop Chrome'], baseURL: `${origin}${basePath}` },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port 43981 --strictPort --base ${basePath}`,
    url: `${origin}${basePath}`,
    reuseExistingServer: false,
  },
})
