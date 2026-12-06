import {defineConfig} from '@playwright/test';
import {randomBytes} from 'node:crypto';

const api = 'http://127.0.0.1:3102';
process.env.MAKANI_BROWSER_TEST_KEY ??= randomBytes(32).toString('hex');
export default defineConfig({
  testDir: './tests/browser',
  use: {launchOptions: {executablePath: process.env.CHROME_PATH}},
  webServer: [
    {command: 'pnpm --filter @makani/api start', url: api + '/health', reuseExistingServer: false,
      env: {PORT: '3102', AUTH_SIGNING_KEY: process.env.MAKANI_BROWSER_TEST_KEY, OTP_LOCAL_ENABLED: '1', NODE_ENV: 'test'}},
    ...['web', 'admin'].map((name, index) => ({
      command: 'pnpm --filter @makani/' + name + ' exec next start -p ' + (3100 + index),
      url: 'http://127.0.0.1:' + (3100 + index) + '/ar', reuseExistingServer: false,
      env: {MAKANI_API_URL: api},
    })),
  ],
});
