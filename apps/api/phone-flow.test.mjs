import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {deliverNextOtp} from './src/modules/identity/index.mjs';

test('local registration, outbox OTP and concurrent lister upgrade work end to end', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const email = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp();
  /** @type {string[]} */
  const challenges = [];
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    const remoteAddress = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    const {json: registration} = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress,
      headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Local phone flow'}});
    const userId = registration().id;
    assert(userId);
    const login = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email, password}});
    const {accessToken, refreshToken} = login.json();

    /** @param {string} url @param {object} payload */
    const post = (url, payload) => api.inject({method: 'POST', url, remoteAddress,
      payload, headers: {authorization: `Bearer ${accessToken}`}});
    const upgrade = () => post('/v1/me/upgrade-to-lister', {listerType: 'OWNER'});
    assert.equal((await upgrade()).statusCode, 409);

    const phone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
    const otp = await post('/v1/auth/otp/request', {phone});
    assert.equal(otp.statusCode, 202);
    const {challengeId} = otp.json();
    challenges.push(challengeId);
    assert.equal(otp.body.includes(phone), false);
    assert.equal((await post('/v1/auth/otp/request', {phone})).statusCode, 429);
    const events = await pool.query('SELECT payload FROM outbox_events WHERE aggregate_id = $1', [challengeId]);
    assert.deepEqual(events.rows, [{payload: {}}]);

    const received = new Map();
    await deliverNextOtp(pool, {async send(message) { received.set(message.challengeId, message); }});
    const delivered = received.get(challengeId);
    assert.equal(delivered?.phone, phone);
    assert.match(delivered?.code, /^[0-9]{6}$/);
    const other = await api.inject({method: 'POST', url: '/v1/auth/otp/verify', payload: {challengeId, code: delivered.code}});
    assert.equal(other.statusCode, 401);
    const attempted = await post('/v1/auth/otp/verify', {challengeId, code: delivered.code === '000000' ? '111111' : '000000'});
    assert.equal(attempted.statusCode, 401);
    const verified = await post('/v1/auth/otp/verify', {challengeId, code: delivered.code});
    assert.equal(verified.statusCode, 200);
    assert.equal(verified.json().phoneVerified, true);
    assert.equal(verified.body.includes(phone), false);
    assert.equal((await post('/v1/auth/otp/verify', {challengeId, code: delivered.code})).statusCode, 401);

    const upgrades = await Promise.all([upgrade(), upgrade()]);
    assert(upgrades.some(response => response.statusCode === 200 && response.json().role === 'LISTER'));
    assert(upgrades.every(response => response.statusCode === 200 || response.statusCode === 401));
    const audit = await pool.query("SELECT event FROM audit_logs WHERE actor_id = $1 AND event = 'identity.lister_upgraded'", [userId]);
    assert.equal(audit.rowCount, 1);
    const updatedSession = await api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress, payload: {refreshToken}});
    assert.equal(updatedSession.statusCode, 200);
    const me = await api.inject({method: 'GET', url: '/v1/me',
      headers: {authorization: `Bearer ${updatedSession.json().accessToken}`}});
    assert.equal(me.json().role, 'LISTER');
  } finally {
    await app.close();
    await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challenges]);
    await pool.query('DELETE FROM users WHERE email = $1', [email]);
    await pool.end();
  }
});
