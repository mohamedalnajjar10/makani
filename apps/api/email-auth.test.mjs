import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';

test('email registration and refresh connect CASL, PostgreSQL and Valkey', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const email = `${randomUUID()}@example.test`;
  const otherEmail = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const key = randomUUID();
  const app = await createApp();
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    const remoteAddress = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    const payload = {email, password, fullName: 'Local test'};
    const register = () => api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress, payload, headers: {'idempotency-key': key}});
    const concurrent = await Promise.all([register(), register()]);
    for (const response of concurrent) assert.equal(response.statusCode, 201);
    assert.equal(concurrent[0].json().id, concurrent[1].json().id);
    const conflict = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress,
      payload: {...payload, fullName: 'Changed'}, headers: {'idempotency-key': key}});
    assert.equal(conflict.statusCode, 409);

    const stored = await pool.query('SELECT password_hash FROM users WHERE email = $1', [email]);
    assert.equal(stored.rowCount, 1);
    assert.match(stored.rows[0].password_hash, /^\$argon2id\$/);

    const auth = await api.inject({method: 'POST', url: '/v1/auth/login', payload: {email, password}});
    assert.equal(auth.statusCode, 200);
    assert.equal(auth.headers['cache-control'], 'no-store');
    const first = auth.json();
    const me = (/** @type {string} */ token) => api.inject({method: 'GET', url: '/v1/me',
      headers: {authorization: `Bearer ${token}`}});
    assert.equal((await me(first.accessToken)).json().role, 'SEEKER');
    const guest = await api.inject({method: 'GET', url: '/v1/me'});
    const update = (/** @type {object} */ payload, /** @type {string | undefined} */ token = undefined) => api.inject({
      method: 'PATCH', url: '/v1/me', payload, headers: token ? {authorization: `Bearer ${token}`} : {},
    });
    assert.equal((await update({fullName: 'Updated name'})).statusCode, 401);
    assert.equal((await update({fullName: 'Updated name', role: 'ADMIN'}, first.accessToken)).statusCode, 400);
    assert.equal(guest.statusCode, 401);
    assert.match(guest.headers['content-type'], /^application\/problem\+json/);
    assert.equal(guest.headers['content-language'], 'ar');

    const list = (/** @type {string} */ token, suffix = '') => api.inject({
      method: 'GET', url: '/v1/me/sessions' + suffix, headers: {authorization: `Bearer ${token}`},
    });
    const own = await list(first.accessToken);
    assert.equal(own.statusCode, 200);
    assert.equal(own.json().items.length, 1);
    const sessionId = own.json().items[0].sessionId;
    await pool.query(`
      INSERT INTO users (full_name, email, password_hash)
      SELECT 'Second test account', $2, password_hash FROM users WHERE email = $1
    `, [email, otherEmail]);
    const second = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email: otherEmail, password}});
    assert.equal(second.statusCode, 200);
    const other = second.json();
    assert.equal((await update({fullName: 'Potential foreign update', id: (await me(other.accessToken)).json().id},
      first.accessToken)).statusCode, 400);
    const updated = await update({fullName: '  Updated name  '}, first.accessToken);
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().fullName, 'Updated name');
    assert.equal((await me(first.accessToken)).json().fullName, 'Updated name');
    assert.equal((await me(other.accessToken)).json().fullName, 'Second test account');
    assert.equal((await list(other.accessToken)).json().items.some(
      (/** @type {{sessionId:string}} */ item) => item.sessionId === sessionId), false);
    const foreign = await api.inject({method: 'DELETE', url: '/v1/me/sessions/' + sessionId,
      headers: {authorization: `Bearer ${other.accessToken}`}});
    assert.equal(foreign.statusCode, 404);
    assert.equal((await api.inject({method: 'POST', url: '/v1/auth/logout-all',
      headers: {authorization: `Bearer ${other.accessToken}`}})).statusCode, 204);
    assert.equal((await me(other.accessToken)).statusCode, 401);
    assert.equal((await list(first.accessToken, '?cursor=invalid')).statusCode, 400);

    const refresh = await api.inject({method: 'POST', url: '/v1/auth/refresh', payload: {refreshToken: first.refreshToken}});
    assert.equal(refresh.statusCode, 200);
    const rotated = refresh.json();
    const logout = await api.inject({method: 'POST', url: '/v1/auth/logout', payload: {refreshToken: rotated.refreshToken}});
    assert.equal(logout.statusCode, 204);
    assert.equal((await me(rotated.accessToken)).statusCode, 401);
  } finally {
    await app.close();
    await pool.query('DELETE FROM users WHERE email IN ($1, $2)', [email, otherEmail]);
    await pool.end();
  }
});
