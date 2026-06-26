import { defineConfig, devices } from "@playwright/test";

const PORT = 5599;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",

  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],

  // Static server for the portfolio (serve.mjs serves this folder).
  webServer: {
    command: "node serve.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 30 * 1000,
  },
});
