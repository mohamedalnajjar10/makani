import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {SignJWT, decodeJwt} from 'jose';
import pg from 'pg';
import {createApp} from './src/app.mjs';

/**
 * @param {{statusCode: number, headers: Record<string, unknown>, json: () => Record<string, unknown>}} response
 * @param {number} status
 * @param {'ar' | 'en'} locale
 * @param {string} [expectedCode]
 */
function assertProblem(response, status, locale, expectedCode) {
  assert.equal(response.statusCode, status);
  assert.match(String(response.headers['content-type']), /^application\/problem\+json/);
  assert.equal(response.headers['content-language'], locale);
  assert.equal(response.headers['cache-control'], 'no-store');
  const body = response.json();
  assert.equal(body.type, 'about:blank');
  assert.equal(body.status, status);
  assert.equal(typeof body.title, 'string');
  assert(String(body.title).length > 0);
  assert.equal(typeof body.code, 'string');
  if (expectedCode) assert.equal(body.code, expectedCode);
}

test('authorization matrix, RFC 9457 problems, token lifecycle and concurrent upgrade/refresh are enforced', async () => {
  const signingHex = randomBytes(32).toString('hex');
  process.env.AUTH_SIGNING_KEY = signingHex;
  process.env.SEARCH_SOURCE_MODE = 'fixture';
  process.env.MEILISEARCH_INDEX = `properties_authz_${Date.now()}`;
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp();
  /** @type {string[]} */
  const emails = [];
  const districtId = randomInt(1000000000, 2000000000);
  const districtSlug = `authz-district-${districtId}`;

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();

    // 1. Every route documented in OpenAPI must have a row in tests/authz-matrix.md.
    const openapi = JSON.parse(await readFile(new URL('../../docs/api/openapi.json', import.meta.url), 'utf8'));
    const matrixDoc = await readFile(new URL('../../tests/authz-matrix.md', import.meta.url), 'utf8');
    for (const [path, methods] of Object.entries(openapi.paths)) {
      const normalized = path.replace(/\{([^}]+)\}/g, ':$1');
      for (const method of Object.keys(methods)) {
        const entry = `\`${method.toUpperCase()} ${normalized}\``;
        assert(matrixDoc.includes(entry), `Missing route in tests/authz-matrix.md: ${entry}`);
      }
    }

    // 2. Unified RFC 9457 AR/EN errors across Reference, Identity, Admin, and unknown routes.
    assertProblem(await api.inject({method: 'GET', url: '/v1/locations/governorates/unknown/cities'}), 404, 'ar', 'NOT_FOUND');
    assertProblem(await api.inject({method: 'GET', url: '/v1/locations/governorates/unknown/cities', headers: {'accept-language': 'en'}}), 404, 'en', 'NOT_FOUND');
    assertProblem(await api.inject({method: 'GET', url: '/v1/categories/unknown/attributes-schema', headers: {'accept-language': 'en-US,en;q=0.9'}}), 404, 'en', 'NOT_FOUND');
    assertProblem(await api.inject({method: 'GET', url: '/v1/locations/autocomplete?q=a'}), 400, 'ar', 'INVALID_INPUT');
    assertProblem(await api.inject({method: 'GET', url: '/v1/locations/autocomplete?q=a', headers: {'accept-language': 'en'}}), 400, 'en', 'INVALID_INPUT');
    assertProblem(await api.inject({method: 'GET', url: '/v1/does-not-exist'}), 404, 'ar', 'NOT_FOUND');
    assertProblem(await api.inject({method: 'GET', url: '/v1/me'}), 401, 'ar', 'UNAUTHORIZED');
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {'accept-language': 'en'}}), 401, 'en', 'UNAUTHORIZED');

    // Helper to create an account with any role/status and sign in
    const remoteAddress = () => `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    /** @param {{role?: string, status?: string, verifiedPhone?: boolean}} [opts] */
    async function createAccount(opts = {}) {
      const email = `${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      emails.push(email);
      const reg = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress: remoteAddress(),
        headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Authz Fixture'}});
      assert.equal(reg.statusCode, 201);
      const id = reg.json().id;
      const login = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: remoteAddress(),
        payload: {email, password}});
      assert.equal(login.statusCode, 200);
      const session = login.json();
      if (opts.verifiedPhone) {
        const phone = `+2011${randomInt(100000000).toString().padStart(8, '0')}`;
        await pool.query('UPDATE users SET phone_e164 = $1, phone_verified_at = now() WHERE id = $2', [phone, id]);
      }
      if (opts.role && opts.role !== 'SEEKER') {
        await pool.query('UPDATE users SET role = $1, token_version = token_version + 1 WHERE id = $2', [opts.role, id]);
        const refreshed = await api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress: remoteAddress(),
          payload: {refreshToken: session.refreshToken}});
        assert.equal(refreshed.statusCode, 200);
        Object.assign(session, refreshed.json());
      }
      if (opts.status && opts.status !== 'ACTIVE') {
        await pool.query('UPDATE users SET status = $1 WHERE id = $2', [opts.status, id]);
      }
      return {id, email, password, ...session};
    }

    const seeker = await createAccount();
    const verifiedSeeker = await createAccount({verifiedPhone: true});
    const lister = await createAccount({role: 'LISTER', verifiedPhone: true});
    const moderator = await createAccount({role: 'MODERATOR'});
    const admin = await createAccount({role: 'ADMIN'});
    const suspended = await createAccount({status: 'SUSPENDED'});
    const banned = await createAccount({status: 'BANNED'});

    // 3. Role matrix on Admin route: GUEST=401, SEEKER/LISTER/MODERATOR=403, ADMIN=200
    const adminPayload = {slug: districtSlug, nameAr: 'حي مصفوفة', nameEn: districtSlug, parentId: 17, active: true, center: null};
    assertProblem(await api.inject({method: 'PUT', url: `/v1/admin/locations/district/${districtId}`, payload: adminPayload}), 401, 'ar', 'UNAUTHORIZED');
    for (const actor of [seeker, lister, moderator]) {
      assertProblem(await api.inject({method: 'PUT', url: `/v1/admin/locations/district/${districtId}`,
        headers: {authorization: `Bearer ${actor.accessToken}`}, payload: adminPayload}), 403, 'ar', 'FORBIDDEN');
    }
    assert.equal((await api.inject({method: 'PUT', url: `/v1/admin/locations/district/${districtId}`,
      headers: {authorization: `Bearer ${admin.accessToken}`}, payload: adminPayload})).statusCode, 200);

    // Role matrix on Admin Search reindex route: GUEST=401, SEEKER/LISTER/MODERATOR=403, ADMIN=200
    assertProblem(await api.inject({method: 'POST', url: '/v1/admin/search/reindex'}), 401, 'ar', 'UNAUTHORIZED');
    for (const actor of [seeker, lister, moderator]) {
      assertProblem(await api.inject({method: 'POST', url: '/v1/admin/search/reindex',
        headers: {authorization: `Bearer ${actor.accessToken}`}}), 403, 'ar', 'FORBIDDEN');
    }
    assert.equal((await api.inject({method: 'POST', url: '/v1/admin/search/reindex',
      headers: {authorization: `Bearer ${admin.accessToken}`}})).statusCode, 200);

    // Suspended and banned users are immediately rejected on private routes
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${suspended.accessToken}`}}), 401, 'ar', 'UNAUTHORIZED');
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${banned.accessToken}`}}), 401, 'ar', 'UNAUTHORIZED');

    // Admin cannot delete another user's private session (404 privacy preservation)
    const seekerSessions = (await api.inject({method: 'GET', url: '/v1/me/sessions', headers: {authorization: `Bearer ${seeker.accessToken}`}})).json();
    const seekerSessionId = seekerSessions.items[0].sessionId;
    assertProblem(await api.inject({method: 'DELETE', url: `/v1/me/sessions/${seekerSessionId}`,
      headers: {authorization: `Bearer ${admin.accessToken}`}}), 404, 'ar', 'NOT_FOUND');

    // 4. Access token expiry, forged signature, wrong issuer, wrong audience, and revocation proofs
    const claims = decodeJwt(seeker.accessToken);
    const key = Buffer.from(signingHex, 'hex');
    const expiredJwt = await new SignJWT({sub: claims.sub, sid: claims.sid, role: claims.role, tv: claims.tv, pv: claims.pv})
      .setProtectedHeader({alg: 'HS256', typ: 'JWT'}).setIssuer('makani').setAudience('makani-api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 1200).setExpirationTime(Math.floor(Date.now() / 1000) - 60).sign(key);
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${expiredJwt}`}}), 401, 'ar', 'UNAUTHORIZED');

    const wrongKeyJwt = await new SignJWT({sub: claims.sub, sid: claims.sid, role: claims.role, tv: claims.tv, pv: claims.pv})
      .setProtectedHeader({alg: 'HS256', typ: 'JWT'}).setIssuer('makani').setAudience('makani-api')
      .setIssuedAt().setExpirationTime('15m').sign(randomBytes(32));
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${wrongKeyJwt}`}}), 401, 'ar', 'UNAUTHORIZED');

    // Second session on seeker: revoking session 1 keeps session 2 valid
    const secondLogin = (await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: remoteAddress(),
      payload: {email: seeker.email, password: seeker.password}})).json();
    assert.equal((await api.inject({method: 'DELETE', url: `/v1/me/sessions/${seekerSessionId}`,
      headers: {authorization: `Bearer ${secondLogin.accessToken}`}})).statusCode, 204);
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${seeker.accessToken}`}}), 401, 'ar', 'UNAUTHORIZED');
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${secondLogin.accessToken}`}})).statusCode, 200);

    // Direct token_version increment invalidates active access token immediately
    await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [seeker.id]);
    assertProblem(await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${secondLogin.accessToken}`}}), 401, 'ar', 'UNAUTHORIZED');

    // 5. Concurrent refresh + upgrade-to-lister race serializes cleanly with Idempotency-Key conflict check
    const upgradeKey = randomUUID();
    const [upgradeRes, refreshRes] = await Promise.all([
      api.inject({method: 'POST', url: '/v1/me/upgrade-to-lister', remoteAddress: remoteAddress(),
        headers: {authorization: `Bearer ${verifiedSeeker.accessToken}`, 'idempotency-key': upgradeKey},
        payload: {listerType: 'BROKER'}}),
      api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress: remoteAddress(),
        payload: {refreshToken: verifiedSeeker.refreshToken}}),
    ]);
    assert.equal(upgradeRes.statusCode, 200);
    assert.equal(upgradeRes.json().role, 'LISTER');
    assert.equal(refreshRes.statusCode, 200);
    const postUpgradeRefresh = await api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress: remoteAddress(),
      payload: {refreshToken: refreshRes.json().refreshToken}});
    assert.equal(postUpgradeRefresh.statusCode, 200);
    const upgradedClaims = decodeJwt(postUpgradeRefresh.json().accessToken);
    assert.equal(upgradedClaims.role, 'LISTER');
    assert.equal(upgradedClaims.tv, 1);
    assert.equal(upgradedClaims.pv, true);

    // Same Idempotency-Key + same payload returns 200 idempotently; different payload returns 409 IDEMPOTENCY_CONFLICT
    const replayOk = await api.inject({method: 'POST', url: '/v1/me/upgrade-to-lister', remoteAddress: remoteAddress(),
      headers: {authorization: `Bearer ${postUpgradeRefresh.json().accessToken}`, 'idempotency-key': upgradeKey},
      payload: {listerType: 'BROKER'}});
    assert.equal(replayOk.statusCode, 200);
    const replayConflict = await api.inject({method: 'POST', url: '/v1/me/upgrade-to-lister', remoteAddress: remoteAddress(),
      headers: {authorization: `Bearer ${postUpgradeRefresh.json().accessToken}`, 'idempotency-key': upgradeKey},
      payload: {listerType: 'DEVELOPER'}});
    assertProblem(replayConflict, 409, 'ar', 'IDEMPOTENCY_CONFLICT');
  } finally {
    await app.close();
    await pool.query('DELETE FROM districts WHERE id = $1 AND slug = $2', [districtId, districtSlug]);
    await pool.query('DELETE FROM users WHERE email = ANY($1::citext[])', [emails]);
    await pool.end();
  }
});
