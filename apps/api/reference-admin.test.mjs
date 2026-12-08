import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';

test('only an admin can maintain reference locations and each edit is audited', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const email = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const district = randomInt(1000000000, 2000000000);
  const slug = `fixture-district-${district}`;
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp();
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    const remoteAddress = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    const registration = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress,
      payload: {email, password, fullName: 'Curator fixture'}, headers: {'idempotency-key': randomUUID()}});
    assert.equal(registration.statusCode, 201);

    async function signIn() {
      const result = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email, password}});
      assert.equal(result.statusCode, 200);
      return result.json().accessToken;
    }

    /** @param {string} token @param {boolean} active */
    function put(token, active) {
      return api.inject({method: 'PUT', url: `/v1/admin/locations/district/${district}`, headers: {authorization: `Bearer ${token}`},
        payload: {slug, nameAr: 'حي للاختبار', nameEn: slug, parentId: 17, active, center: null}});
    }
    assert.equal((await api.inject({method: 'PUT', url: `/v1/admin/locations/district/${district}`,
      payload: {slug, nameAr: 'حي للاختبار', nameEn: slug, parentId: 17, active: true, center: null}})).statusCode, 401);
    assert.equal((await put(await signIn(), true)).statusCode, 403);
    await pool.query("UPDATE users SET role = 'ADMIN', token_version = token_version + 1 WHERE email = $1", [email]);
    const admin = await signIn();
    assert.equal((await put(admin, true)).statusCode, 200);
    const match = await api.inject({method: 'GET', url: `/v1/locations/autocomplete?q=${slug}`});
    assert.equal(match.json()[0]?.slug, slug);
    assert.equal((await put(admin, false)).statusCode, 200);
    const hidden = await api.inject({method: 'GET', url: `/v1/locations/autocomplete?q=${slug}`});
    assert.deepEqual(hidden.json(), []);
    const audit = await pool.query(`
      SELECT id FROM audit_logs WHERE event = 'reference.location_curated' AND resource_id = md5($1)::uuid
    `, [`location:district:${district}`]);
    assert.equal(audit.rowCount, 2);
  } finally {
    await app.close();
    await pool.query('DELETE FROM districts WHERE id = $1 AND slug = $2', [district, slug]);
    await pool.query('DELETE FROM users WHERE email = $1', [email]);
    await pool.end();
  }
});
