import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {exportJWK, generateKeyPair, SignJWT} from 'jose';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {verifyProviderToken} from './src/modules/identity/oauth.mjs';

for (const [provider, issuer] of /** @type {const} */ ([
  ['google', 'https://accounts.google.com'], ['apple', 'https://appleid.apple.com'],
])) {
  test(`${provider} verifies signature, issuer, audience, expiry and nonce`, async () => {
    const keys = await generateKeyPair('RS256');
    const alternate = await generateKeyPair('RS256');
    const nonce = 'fixture-nonce';
    const audience = 'makani.test.client';
    const args = {iss: issuer, aud: audience, sub: 'fixture-user', exp: Math.floor(Date.now() / 1000) + 300, nonce};
    const sign = (/** @type {import('jose').JWTPayload} */ claims, key = keys.privateKey) =>
      new SignJWT(claims).setProtectedHeader({alg: 'RS256'}).setIssuedAt().sign(key);
    const verify = (/** @type {string} */ jwt) => verifyProviderToken(provider, jwt, nonce, [audience], async () => keys.publicKey);

    assert.equal((await verify(await sign(args))).sub, 'fixture-user');
    await assert.rejects(verify(await sign(args, alternate.privateKey)), {status: 401});
    await assert.rejects(verify(await sign({...args, iss: 'https://example.test'})), {status: 401});
    await assert.rejects(verify(await sign({...args, aud: 'other-client'})), {status: 401});
    await assert.rejects(verify(await sign({...args, exp: 1})), {status: 401});
    await assert.rejects(verify(await sign({...args, nonce: 'other-nonce'})), {status: 401});
  });
}

test('Google and Apple HTTP OAuth endpoints mint single-use nonces, bind identities and create sessions', async () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    GOOGLE_CLIENT_IDS: process.env.GOOGLE_CLIENT_IDS,
    APPLE_CLIENT_IDS: process.env.APPLE_CLIENT_IDS,
    OAUTH_TEST_JWKS: process.env.OAUTH_TEST_JWKS,
  };
  const keys = await generateKeyPair('RS256');
  const publicJwk = {...await exportJWK(keys.publicKey), kid: 'test-oauth-kid', use: 'sig', alg: 'RS256'};
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'test';
  process.env.GOOGLE_CLIENT_IDS = 'makani.google.test';
  process.env.APPLE_CLIENT_IDS = 'makani.apple.test';
  process.env.OAUTH_TEST_JWKS = JSON.stringify({keys: [publicJwk]});

  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp();
  /** @type {string[]} */
  const userIds = [];
  const conflictEmail = `${randomUUID()}@example.test`;

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    const remoteAddress = () => `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

    for (const [provider, issuer, aud, email, fullName] of /** @type {const} */ ([
      ['google', 'https://accounts.google.com', 'makani.google.test', `${randomUUID()}@example.test`, 'Google Seeker'],
      ['apple', 'https://appleid.apple.com', 'makani.apple.test', `${randomUUID()}@example.test`, 'Apple Seeker'],
    ])) {
      const sub = `${provider}-${randomUUID()}`;
      const challenge1 = await api.inject({method: 'POST', url: '/v1/auth/oauth/challenge',
        remoteAddress: remoteAddress(), payload: {provider}});
      assert.equal(challenge1.statusCode, 200);
      const {nonce: nonce1} = challenge1.json();
      assert.match(nonce1, /^[A-Za-z0-9_-]{43}$/);

      const token1 = await new SignJWT({
        iss: issuer, aud, sub, nonce: nonce1, email,
        email_verified: provider === 'apple' ? 'true' : true,
        ...(provider === 'google' ? {name: fullName, azp: aud} : {}),
      }).setProtectedHeader({alg: 'RS256', kid: 'test-oauth-kid'}).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);

      const signIn1 = await api.inject({method: 'POST', url: `/v1/auth/oauth/${provider}`,
        remoteAddress: remoteAddress(),
        payload: {idToken: token1, nonce: nonce1, platform: 'WEB', ...(provider === 'apple' ? {fullName} : {})}});
      assert.equal(signIn1.statusCode, 200);
      const session1 = signIn1.json();
      const me1 = await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${session1.accessToken}`}});
      assert.equal(me1.statusCode, 200);
      assert.equal(me1.json().fullName, fullName);
      userIds.push(me1.json().id);

      // Replaying the same single-use nonce must be rejected with 401
      const replay = await api.inject({method: 'POST', url: `/v1/auth/oauth/${provider}`,
        remoteAddress: remoteAddress(), payload: {idToken: token1, nonce: nonce1, platform: 'WEB'}});
      assert.equal(replay.statusCode, 401);

      // Returning sign-in with a new nonce reuses the exact same bound user account
      const challenge2 = await api.inject({method: 'POST', url: '/v1/auth/oauth/challenge',
        remoteAddress: remoteAddress(), payload: {provider}});
      const {nonce: nonce2} = challenge2.json();
      const token2 = await new SignJWT({iss: issuer, aud, sub, nonce: nonce2, email, email_verified: true, ...(provider === 'google' ? {azp: aud} : {})})
        .setProtectedHeader({alg: 'RS256', kid: 'test-oauth-kid'}).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
      const signIn2 = await api.inject({method: 'POST', url: `/v1/auth/oauth/${provider}`,
        remoteAddress: remoteAddress(), payload: {idToken: token2, nonce: nonce2, platform: 'WEB'}});
      assert.equal(signIn2.statusCode, 200);
      const me2 = await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${signIn2.json().accessToken}`}});
      assert.equal(me2.json().id, me1.json().id);
    }

    // Existing account with same email causes 409 Conflict instead of silent takeover
    const {rows: [existing]} = await pool.query("INSERT INTO users (email, full_name) VALUES ($1, 'Existing Owner') RETURNING id", [conflictEmail]);
    userIds.push(existing.id);
    const conflictChallenge = (await api.inject({method: 'POST', url: '/v1/auth/oauth/challenge',
      remoteAddress: remoteAddress(), payload: {provider: 'google'}})).json();
    const conflictJwt = await new SignJWT({
      iss: 'https://accounts.google.com', aud: 'makani.google.test', azp: 'makani.google.test',
      sub: `conflict-${randomUUID()}`, nonce: conflictChallenge.nonce, email: conflictEmail, email_verified: true, name: 'Conflict',
    }).setProtectedHeader({alg: 'RS256', kid: 'test-oauth-kid'}).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
    const conflictRes = await api.inject({method: 'POST', url: '/v1/auth/oauth/google',
      remoteAddress: remoteAddress(), payload: {idToken: conflictJwt, nonce: conflictChallenge.nonce, platform: 'WEB'}});
    assert.equal(conflictRes.statusCode, 409);
  } finally {
    await app.close();
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await pool.end();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
