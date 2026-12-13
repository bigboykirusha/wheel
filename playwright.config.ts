import { defineConfig, devices } from '@playwright/test'

// DNS host isolation and the keyboard/mouse workflow only run on desktop Chromium.
// Mobile projects exercise the separate-origin inline embed and both staff roles directly.
const desktopOnly = [
  '**/multi-host.spec.ts',
  '**/staff-desktop.spec.ts',
  ...(process.env.E2E_BASE_URL ? ['**/inline.spec.ts'] : []),
]
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3123'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 45_000,
  use: {
    baseURL,
    trace: 'on-first-retry',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  globalSetup: process.env.E2E_BASE_URL ? undefined : './scripts/e2e-server.mjs',
  projects: [
    {
      name: 'mobile-android-360',
      testIgnore: desktopOnly,
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 360, height: 640 },
      },
    },
    {
      name: 'mobile-ios-390',
      testIgnore: desktopOnly,
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop-1440',
      testIgnore: process.env.E2E_BASE_URL ? ['**/multi-host.spec.ts', '**/inline.spec.ts'] : [],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
})
