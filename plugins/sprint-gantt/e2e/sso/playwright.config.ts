import { defineConfig } from "@playwright/test";
import { CACHE, WEB } from "../env.js";

// Sign-in through an OIDC provider, against the image that
// deploy/test.sh starts with Dex and password sign-in turned off.
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: `${CACHE}/sso-results`,
  reporter: [["list"]],
  use: {
    baseURL: WEB,
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
