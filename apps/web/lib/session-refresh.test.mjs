import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  clearRefreshCoordinatorState,
  forgetRefreshToken,
  isAccessTokenUsable,
  isSecureCookieFromRequest,
  refreshSessionSingleFlight,
} from './session-refresh.mjs';

/** @param {number} expSeconds */
function makeJwt(expSeconds) {
  const encode = (/** @type {unknown} */ value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({alg: 'HS256', typ: 'JWT'})}.${encode({sub: 'user-1', exp: expSeconds})}.signature`;
}

test('refreshSessionSingleFlight deduplicates concurrent refreshes and caches short grace reuse', async () => {
  clearRefreshCoordinatorState();
  let calls = 0;
  /** @type {(value: {status: number, data: {accessToken: string, refreshToken: string}}) => void} */
  let release = () => {};
  const gate = new Promise(resolve => {
    release = resolve;
  });

  const perform = async () => {
    calls += 1;
    return /** @type {Promise<{status: number, data: {accessToken: string, refreshToken: string}}>} */ (gate);
  };

  const pending = Promise.all(
    Array.from({length: 5}, () => refreshSessionSingleFlight('refresh-token-A', perform)),
  );
  release({status: 200, data: {accessToken: 'access-B', refreshToken: 'refresh-B'}});
  const results = await pending;

  assert.equal(calls, 1);
  assert.equal(results.every(r => r.ok && r.tokens.accessToken === 'access-B' && r.tokens.refreshToken === 'refresh-B'), true);
  assert.equal(results.filter(r => !r.deduplicated).length, 1);
  assert.equal(results.filter(r => r.deduplicated).length, 4);

  // Follow-up arrival right after completion (before Set-Cookie lands in browser) hits grace cache
  const late = await refreshSessionSingleFlight('refresh-token-A', async () => {
    calls += 1;
    return {status: 401};
  });
  assert.equal(calls, 1);
  assert.equal(late.ok, true);
  if (late.ok) {
    assert.equal(late.tokens.accessToken, 'access-B');
    assert.equal(late.deduplicated, true);
  }

  // Logout evicts the grace cache immediately
  forgetRefreshToken('refresh-token-A');
  const afterLogout = await refreshSessionSingleFlight('refresh-token-A', async () => {
    calls += 1;
    return {status: 401};
  });
  assert.equal(calls, 2);
  assert.equal(afterLogout.ok, false);
  if (!afterLogout.ok) {
    assert.equal(afterLogout.revoke, true);
  }
});

test('refreshSessionSingleFlight does not revoke cookies on transient upstream errors', async () => {
  clearRefreshCoordinatorState();
  const networkFailure = await refreshSessionSingleFlight('refresh-transient', async () => null);
  assert.deepEqual(networkFailure, {ok: false, revoke: false, status: 0, deduplicated: false});

  const upstreamError = await refreshSessionSingleFlight('refresh-503', async () => ({status: 503}));
  assert.deepEqual(upstreamError, {ok: false, revoke: false, status: 503, deduplicated: false});

  const unauthorized = await refreshSessionSingleFlight('refresh-401', async () => ({status: 401}));
  assert.deepEqual(unauthorized, {ok: false, revoke: true, status: 401, deduplicated: false});
});

test('isSecureCookieFromRequest agrees on loopback HTTP vs HTTPS and configured origin', () => {
  assert.equal(isSecureCookieFromRequest({configuredOrigin: 'https://makani.eg', nodeEnv: 'development'}), true);
  assert.equal(isSecureCookieFromRequest({configuredOrigin: 'http://localhost:3000', nodeEnv: 'production'}), false);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'production', host: '127.0.0.1:3000', protocol: 'http:'}), false);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'production', host: 'localhost:3000', protocol: 'http:'}), false);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'production', host: '[::1]:3000', protocol: 'http:'}), false);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'production', host: '127.0.0.1:3000', forwardedProto: 'https'}), true);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'production', host: 'makani.eg', protocol: 'http:'}), true);
  assert.equal(isSecureCookieFromRequest({nodeEnv: 'development', host: 'makani.eg', protocol: 'http:'}), false);
});

test('isAccessTokenUsable checks structure and 30s expiry skew', () => {
  const now = 1_700_000_000_000;
  const nowSec = Math.floor(now / 1000);
  assert.equal(isAccessTokenUsable(undefined, now), false);
  assert.equal(isAccessTokenUsable('not-a-jwt', now), false);
  assert.equal(isAccessTokenUsable(makeJwt(nowSec + 10), now), false);
  assert.equal(isAccessTokenUsable(makeJwt(nowSec + 30), now), false);
  assert.equal(isAccessTokenUsable(makeJwt(nowSec + 60), now), true);
});
