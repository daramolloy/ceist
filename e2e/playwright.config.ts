// Ticket A: Playwright run of the host screen against the mock room (scripts/mock-room.mjs).
// Run: npm run e2e   (browsers always muted)
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "host.spec.ts",
  timeout: 60_000,
  reporter: "list",
  outputDir: "../test-results/e2e",
  use: {
    baseURL: "http://localhost:5300",
    viewport: { width: 1920, height: 1080 },
    launchOptions: { args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "node scripts/mock-room.mjs",
    cwd: "..",
    url: "http://localhost:5300/host/",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { MOCK_BOTS: "3", MOCK_SPEED: "0.4" },
  },
});
