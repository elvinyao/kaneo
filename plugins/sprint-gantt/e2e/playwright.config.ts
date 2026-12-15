import { defineConfig } from "@playwright/test";
import { CACHE, WEB } from "./env.js";

// Runs against the Kaneo that dev/integration.sh starts and seeds.
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  // Needs the OIDC provider that deploy/test.sh starts.
  testIgnore: "sso/**",
  globalSetup: "./global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: `${CACHE}/results`,
  reporter: [
    ["list"],
    ["html", { outputFolder: `${CACHE}/report`, open: "never" }],
  ],
  use: {
    baseURL: WEB,
    locale: "en-US",
    timezoneId: "Asia/Tokyo",
    viewport: { width: 1440, height: 900 },
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
