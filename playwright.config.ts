import { defineConfig } from '@playwright/test'

/**
 * The ride tests (docs/ride-tests.md). They ride the built app, not the development one, on the fake trainer.
 * Two copies: the plain one, and one with accounts on, against the stand-in for Supabase, for rides with a friend.
 */
const SOLO = 4173
const ACCOUNTS = 4174

export default defineConfig({
  testDir: 'tests/rides',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No second try: a ride that fails now and then is a broken ride, or a broken test. Either gets fixed.
  retries: 0,
  workers: process.env.CI ? 4 : undefined,
  timeout: 240_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${SOLO}`,
    viewport: { width: 1280, height: 720 },
    // The browser's own copy of the app (docs/offline.md) would answer in place of the build under test.
    serviceWorkers: 'block',
    timezoneId: 'America/Denver',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    { name: 'solo', testIgnore: /friend/ },
    { name: 'friend', testMatch: /friend/, use: { baseURL: `http://localhost:${ACCOUNTS}` } },
  ],
  webServer: [
    { command: `npx vite preview --outDir dist-test/solo --port ${SOLO} --strictPort`, port: SOLO, reuseExistingServer: !process.env.CI },
    { command: `npx vite preview --outDir dist-test/accounts --port ${ACCOUNTS} --strictPort`, port: ACCOUNTS, reuseExistingServer: !process.env.CI },
  ],
})
