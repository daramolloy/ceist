import { defineConfig, devices } from '@playwright/test';

// Phone UI smoke test against the built app served by wrangler dev on 5311 (same origin as the API).
export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['host*.spec.ts'], // ticket A's host tests have their own configs in e2e/
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:5311',
    ...devices['Pixel 7'],
    launchOptions: { args: ['--mute-audio'] },
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'phone', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run build && npx wrangler dev --local --port 5311 --ip 127.0.0.1 --var TIMING_SCALE:0.5 --persist-to .wrangler/e2e-state --show-interactive-dev-session=false',
    url: 'http://127.0.0.1:5311/play/',
    reuseExistingServer: false,
    // the build alone can take 2+ minutes on a WSL /mnt/c checkout
    timeout: 360_000,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
