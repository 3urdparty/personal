import { defineConfig, devices } from "@playwright/test"
export default defineConfig({
  testDir: "./tests/movement/browser",
  workers: 1,
  timeout: 60000,
  use: { baseURL: "http://127.0.0.1:4347", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        },
      },
    },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "bunx astro preview --host 127.0.0.1 --port 4347 --ignore-lock",
    url: "http://127.0.0.1:4347/movements/",
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
})
