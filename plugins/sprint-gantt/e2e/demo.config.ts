import { defineConfig } from "@playwright/test";
import { CACHE, WEB } from "./env.js";

// Records the usage video (usage.demo.ts) against the Kaneo that
// dev/integration.sh starts and seeds:
//   dev/integration.sh --config demo.config.ts
export default defineConfig({
  testDir: ".",
  testMatch: "usage.demo.ts",
  globalSetup: "./global-setup.ts",
  workers: 1,
  timeout: 10 * 60_000,
  expect: { timeout: 15_000 },
  outputDir: `${CACHE}/demo-results`,
  reporter: [["list"]],
  use: {
    baseURL: WEB,
    locale: "en-US",
    timezoneId: "Asia/Tokyo",
    viewport: { width: 1440, height: 900 },
    actionTimeout: 15_000,
  },
});
