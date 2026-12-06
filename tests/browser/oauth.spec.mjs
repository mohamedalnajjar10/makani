import {createPrivateKey, createSign, randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';

/**
 * Signs an RS256 OIDC fixture token with the ephemeral Playwright run keypair.
 * @param {Record<string, unknown>} payload
 */
function signOAuthFixture(payload) {
  const jwk = JSON.parse(process.env.MAKANI_BROWSER_OAUTH_PRIVATE_JWK || '{}');
  const key = createPrivateKey({key: jwk, format: 'jwk'});
  const encode = (/** @type {unknown} */ obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({alg: 'RS256', typ: 'JWT', kid: 'browser-oauth-kid'});
  const now = Math.floor(Date.now() / 1000);
  const body = encode({...payload, iat: now, exp: now + 300});
  const sig = createSign('RSA-SHA256').update(`${header}.${body}`).sign(key).toString('base64url');
  return `${header}.${body}.${sig}`;
}

test('Arabic web account supports Google and Apple OAuth sign-in with server nonces and HttpOnly cookies', async ({page}) => {
  const googleEmail = `google-${randomUUID()}@example.test`;
  const appleEmail = `apple-${randomUUID()}@example.test`;

  await page.exposeFunction('__signGoogleFixture', (/** @type {string} */ nonce) => signOAuthFixture({
    iss: 'https://accounts.google.com', aud: 'makani.browser.google', azp: 'makani.browser.google',
    sub: `g-${googleEmail}`, nonce, email: googleEmail, email_verified: true, name: 'مستخدم جوجل',
  }));
  await page.exposeFunction('__signAppleFixture', (/** @type {string} */ nonce) => signOAuthFixture({
    iss: 'https://appleid.apple.com', aud: 'makani.browser.apple',
    sub: `a-${appleEmail}`, nonce, email: appleEmail, email_verified: 'true',
  }));

  // Block external Google/Apple CDN scripts during local automated test and provide local browser SDK stubs.
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.route('https://appleid.cdn-apple.com/**', route => route.abort());
  await page.addInitScript(() => {
    /** @type {{nonce?: string, callback?: Function}} */
    let gConfig = {};
    /** @type {any} */ (window).google = {
      accounts: {
        id: {
          initialize(/** @type {{nonce: string, callback: Function}} */ config) { gConfig = config; },
          async prompt() {
            const credential = await /** @type {any} */ (window).__signGoogleFixture(gConfig.nonce);
            await gConfig.callback?.({credential});
          },
        },
      },
    };
    /** @type {{nonce?: string}} */
    let aConfig = {};
    /** @type {any} */ (window).AppleID = {
      auth: {
        init(/** @type {{nonce: string}} */ config) { aConfig = config; },
        async signIn() {
          const id_token = await /** @type {any} */ (window).__signAppleFixture(aConfig.nonce);
          return {authorization: {id_token}, user: {name: {firstName: 'مستخدم', lastName: 'آبل'}}};
        },
      },
    };
  });

  await page.goto('http://127.0.0.1:3100/ar/account');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  // Google flow
  await page.getByRole('button', {name: 'المتابعة باستخدام Google'}).click();
  await expect(page.getByText('مستخدم جوجل')).toBeVisible();
  const googleCookies = (await page.context().cookies()).filter(c => ['makani_access', 'makani_refresh'].includes(c.name));
  expect(googleCookies).toHaveLength(2);
  expect(googleCookies.every(c => c.httpOnly && c.sameSite === 'Lax')).toBe(true);
  await page.getByRole('button', {name: 'تسجيل الخروج'}).click();
  await expect(page.getByRole('button', {name: 'المتابعة باستخدام Apple'})).toBeVisible();

  // Apple flow
  await page.getByRole('button', {name: 'المتابعة باستخدام Apple'}).click();
  await expect(page.getByText('مستخدم آبل')).toBeVisible();
  const appleCookies = (await page.context().cookies()).filter(c => ['makani_access', 'makani_refresh'].includes(c.name));
  expect(appleCookies).toHaveLength(2);
  expect(appleCookies.every(c => c.httpOnly && c.sameSite === 'Lax')).toBe(true);
  await page.getByRole('button', {name: 'تسجيل الخروج'}).click();
  await expect(page.getByRole('button', {name: 'تسجيل الدخول'})).toBeVisible();
});
