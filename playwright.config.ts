import { defineConfig, devices } from '@playwright/test';
import { TEST_CLIENT_ID, TEST_CLIENT_SECRET } from './tests/fakeGoogle';

// Not the ports of `npm run dev:all`, so that both can run at the same time
const HUB_PORT = '8788';
const APP_PORT = '5174';
const BUILD_PORT = '5175';
const GOOGLE_PORT = '8789';
const BUILD_DIR = 'node_modules/.e2e-dist';

export const BUILD_URL = `http://localhost:${BUILD_PORT}`;
// Another site for the browser, as the real Google is
export const GOOGLE_URL = `http://127.0.0.1:${GOOGLE_PORT}`;

// These values win over any .env file
const env = {
  HUB_PORT,
  VITE_PRESENCE_ENABLED: 'true',
  SITE_ORIGIN: `http://localhost:${APP_PORT}`,
  GOOGLE_CLIENT_ID: TEST_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: TEST_CLIENT_SECRET,
  OIDC_AUTHORIZATION_URL: `${GOOGLE_URL}/auth`,
  OIDC_TOKEN_URL: `${GOOGLE_URL}/token`,
  OIDC_JWKS_URL: `${GOOGLE_URL}/certs`,
};

export default defineConfig({
  testDir: 'e2e',
  // Lets CI split the tests evenly, and not by file
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Drawing the 3D map can be slow, more so for several browsers at once
  workers: 1,
  // Without a GPU, the CI runners take longer to respond
  timeout: process.env.CI ? 180_000 : 60_000,
  expect: { timeout: process.env.CI ? 60_000 : 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    // The default headless shell has no GPU or back/forward cache
    channel: 'chromium',
    baseURL: `http://localhost:${APP_PORT}`,
  },
  webServer: [
    {
      command: 'npx tsx e2e/googleServer.ts',
      url: `${GOOGLE_URL}/certs`,
      env: { GOOGLE_PORT },
    },
    {
      command: 'npx tsx server/hub.ts',
      url: `http://localhost:${HUB_PORT}/health`,
      env,
    },
    {
      command: `npx vite --port ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}`,
      env,
    },
    {
      command: `npx vite build --mode test --outDir ${BUILD_DIR} && npx vite preview --outDir ${BUILD_DIR} --port ${BUILD_PORT} --strictPort`,
      url: BUILD_URL,
      env,
    },
  ],
});
