import {defineConfig} from '@playwright/test';
import {generateKeyPairSync, randomBytes} from 'node:crypto';

const api = 'http://127.0.0.1:3102';
process.env.MAKANI_BROWSER_TEST_KEY ??= randomBytes(32).toString('hex');
if (!process.env.MAKANI_BROWSER_OAUTH_PRIVATE_JWK || !process.env.MAKANI_BROWSER_OAUTH_PUBLIC_JWKS) {
  const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
  const pub = {...publicKey.export({format: 'jwk'}), kid: 'browser-oauth-kid', use: 'sig', alg: 'RS256'};
  const priv = {...privateKey.export({format: 'jwk'}), kid: 'browser-oauth-kid', use: 'sig', alg: 'RS256'};
  process.env.MAKANI_BROWSER_OAUTH_PRIVATE_JWK = JSON.stringify(priv);
  process.env.MAKANI_BROWSER_OAUTH_PUBLIC_JWKS = JSON.stringify({keys: [pub]});
}

export default defineConfig({
  testDir: './tests/browser',
  use: {launchOptions: {executablePath: process.env.CHROME_PATH}},
  webServer: [
    {command: 'pnpm --filter @makani/api start', url: api + '/health', reuseExistingServer: false,
      env: {
        PORT: '3102', AUTH_SIGNING_KEY: process.env.MAKANI_BROWSER_TEST_KEY,
        OTP_LOCAL_ENABLED: '1', NODE_ENV: 'test',
        TRUSTED_PROXY_IPS: '127.0.0.1,::1',
        GOOGLE_CLIENT_IDS: 'makani.browser.google',
        OAUTH_TEST_JWKS: process.env.MAKANI_BROWSER_OAUTH_PUBLIC_JWKS,
      }},
    ...['web', 'admin'].map((name, index) => ({
      command: 'pnpm --filter @makani/' + name + ' exec next start -p ' + (3100 + index),
      url: 'http://127.0.0.1:' + (3100 + index) + '/ar', reuseExistingServer: false,
      env: {
        MAKANI_API_URL: api,
        ...(name === 'web' ? {
          MAKANI_WEB_ORIGIN: 'http://127.0.0.1:3100',
          MAKANI_LEGAL_DRAFT: '1',
          GOOGLE_CLIENT_IDS: 'makani.browser.google',
        } : {MAKANI_ADMIN_ORIGIN: 'http://127.0.0.1:3101'}),
      },
    })),
  ],
});
