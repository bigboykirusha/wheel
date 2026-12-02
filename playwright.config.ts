import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3123'
const publicOrigin = 'http://wheel.localhost:3124'
const adminOrigin = 'http://admin-wheel.localhost:3124'
const tildaOrigin = 'http://tilda.localhost:3125'

const testServer = {
  command: 'node scripts/e2e-server.mjs',
  reuseExistingServer: false,
  timeout: 45_000,
  env: {
    HOST: '127.0.0.1',
    NODE_ENV: 'production',
    BETTER_AUTH_SECRET: 'e2e-only-test-secret-key-at-least-32-characters-long',
    SPIN_RATE_LIMIT_PER_HOUR_PER_IP: '100',
  },
}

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
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          ...testServer,
          url: `${baseURL}/api/healthz`,
          env: {
            ...testServer.env,
            PORT: '3123',
            DATABASE_PATH: './data/e2e-wheel.db',
            UPLOADS_DIR: './data/e2e-uploads',
            PUBLIC_APP_ORIGIN: baseURL,
            ADMIN_APP_ORIGIN: baseURL,
            NUXT_PUBLIC_APP_ORIGIN: baseURL,
            BETTER_AUTH_URL: baseURL,
          },
        },
        {
          ...testServer,
          url: 'http://127.0.0.1:3124/api/healthz',
          env: {
            ...testServer.env,
            PORT: '3124',
            DATABASE_PATH: './data/e2e-multi-host-wheel.db',
            UPLOADS_DIR: './data/e2e-multi-host-uploads',
            PUBLIC_APP_ORIGIN: publicOrigin,
            ADMIN_APP_ORIGIN: adminOrigin,
            BETTER_AUTH_URL: adminOrigin,
            NUXT_PUBLIC_APP_ORIGIN: publicOrigin,
            TILDA_ALLOWED_ORIGINS: `${tildaOrigin} ${adminOrigin}`,
          },
        },
      ],
  projects: [
    {
      name: 'mobile-android-360',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 360, height: 640 },
      },
    },
    {
      name: 'mobile-ios-390',
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop-1440',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
})
