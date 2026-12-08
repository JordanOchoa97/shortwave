import { defineConfig } from "@playwright/test";

const baseURL = process.env.SHORTWAVE_E2E_ORIGIN;
if (!baseURL) throw new Error("Run make e2e to start the isolated Worker.");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 35_000,
  forbidOnly: true,
  reporter: [
    ["line"],
    ["html", { open: "never", outputFolder: "../.local/playwright/report" }],
  ],
  outputDir: "../.local/playwright/test-results",
  use: {
    browserName: "chromium",
    channel: "chromium",
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    reducedMotion: "reduce",
  },
});
