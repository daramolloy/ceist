// Ticket A: the host screen against the real room (ticket B's Worker + Durable Object) under wrangler dev on 5301.
// Run: npm run e2e:real   (browsers always muted)
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'host-real.spec.ts',
  timeout: 90_000,
  reporter: 'list',
  outputDir: '../test-results/e2e-real',
  use: {
    baseURL: 'http://127.0.0.1:5301',
    viewport: { width: 1920, height: 1080 },
    launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run build && npx wrangler dev --local --port 5301 --ip 127.0.0.1 --var TIMING_SCALE:0.4 --persist-to .wrangler/e2e-host --show-interactive-dev-session=false',
    cwd: '..',
    url: 'http://127.0.0.1:5301/host/',
    reuseExistingServer: false,
    timeout: 180_000,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
