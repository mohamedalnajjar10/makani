import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {deliverNextOtp, takeNextLocalOtp} from './src/modules/identity/index.mjs';
import {PhoneVerification} from './src/modules/identity/phone.mjs';

test('local registration, outbox OTP and concurrent lister upgrade work end to end', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const email = `${randomUUID()}@example.test`;
  const otherEmail = `${randomUUID()}@example.test`;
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

    /** @param {string} url @param {object} payload @param {Record<string, string>} [extraHeaders] */
    const post = (url, payload, extraHeaders = {}) => api.inject({method: 'POST', url, remoteAddress,
      payload, headers: {authorization: `Bearer ${accessToken}`, ...extraHeaders}});
    const upgradeKey = randomUUID();
    const upgrade = (key = upgradeKey, listerType = 'OWNER') =>
      post('/v1/me/upgrade-to-lister', {listerType}, {'idempotency-key': key});
    assert.equal((await upgrade()).statusCode, 409);

    const phone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
    const otp = await post('/v1/auth/otp/request', {phone});
    assert.equal(otp.statusCode, 202);
    const {challengeId, expiresAt} = otp.json();
    const ttlSeconds = (Date.parse(expiresAt) - Date.now()) / 1000;
    assert(ttlSeconds > 285 && ttlSeconds <= 305, `Expected ~5-minute OTP expiry, got ${ttlSeconds}s`);
    challenges.push(challengeId);
    assert.equal(otp.body.includes(phone), false);
    assert.equal((await post('/v1/auth/otp/request', {phone})).statusCode, 429);
    const events = await pool.query('SELECT payload FROM outbox_events WHERE aggregate_id = $1', [challengeId]);
    assert.deepEqual(events.rows, [{payload: {}}]);

    assert.equal(await deliverNextOtp(pool, {async send() { assert.fail('Local OTP reached a live provider'); }}, challengeId), false);
    const oldKey = process.env.AUTH_SIGNING_KEY;
    process.env.AUTH_SIGNING_KEY_PREVIOUS = oldKey;
    process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
    const delivered = await takeNextLocalOtp(pool, challengeId);
    assert(delivered);
    assert.equal(await takeNextLocalOtp(pool, challengeId), null);
    assert.match(delivered?.code, /^[0-9]{6}$/);
    const other = await api.inject({method: 'POST', url: '/v1/auth/otp/verify', payload: {challengeId, code: delivered.code}});
    assert.equal(other.statusCode, 401);
    await pool.query(`
      INSERT INTO users (full_name, email, password_hash)
      SELECT 'Foreign challenge test', $2, password_hash FROM users WHERE email = $1
    `, [email, otherEmail]);
    const otherLogin = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email: otherEmail, password}});
    assert.equal(otherLogin.statusCode, 200);
    const foreign = await api.inject({method: 'POST', url: '/v1/auth/otp/verify', remoteAddress,
      payload: {challengeId, code: delivered.code}, headers: {authorization: `Bearer ${otherLogin.json().accessToken}`}});
    assert.equal(foreign.statusCode, 404);
    const attempted = await post('/v1/auth/otp/verify', {challengeId, code: delivered.code === '000000' ? '111111' : '000000'});
    assert.equal(attempted.statusCode, 401);
    const verified = await post('/v1/auth/otp/verify', {challengeId, code: delivered.code});
    assert.equal(verified.statusCode, 200);
    assert.equal(verified.json().phoneVerified, true);
    process.env.AUTH_SIGNING_KEY = oldKey;
    delete process.env.AUTH_SIGNING_KEY_PREVIOUS;
    assert.equal(verified.body.includes(phone), false);
    assert.equal((await post('/v1/auth/otp/verify', {challengeId, code: delivered.code})).statusCode, 401);

    async function anotherChallenge() {
      const number = `+2011${randomInt(100000000).toString().padStart(8, '0')}`;
      const response = await post('/v1/auth/otp/request', {phone: number});
      assert.equal(response.statusCode, 202);
      const id = response.json().challengeId;
      challenges.push(id);
      const message = await takeNextLocalOtp(pool, id);
      assert(message);
      return {challengeId: id, code: message.code};
    }
    const locked = await anotherChallenge();
    const wrongCode = locked.code === '000000' ? '111111' : '000000';
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await post('/v1/auth/otp/verify', {...locked, code: wrongCode})).statusCode, 401);
    }
    assert.equal((await post('/v1/auth/otp/verify', locked)).statusCode, 401);
    const expired = await anotherChallenge();
    await pool.query("UPDATE otp_challenges SET expires_at = now() - interval '1 second' WHERE id = $1", [expired.challengeId]);
    assert.equal((await post('/v1/auth/otp/verify', expired)).statusCode, 401);

    const upgrades = await Promise.all([upgrade(), upgrade()]);
    assert(upgrades.some(response => response.statusCode === 200 && response.json().role === 'LISTER'));
    assert(upgrades.every(response => response.statusCode === 200 || response.statusCode === 401));
    const audit = await pool.query("SELECT event FROM audit_logs WHERE actor_id = $1 AND event = 'identity.lister_upgraded'", [userId]);
    assert.equal(audit.rowCount, 1);
    assert.equal((await upgrade(upgradeKey, 'BROKER')).statusCode, 401);
    const updatedSession = await api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress, payload: {refreshToken}});
    assert.equal(updatedSession.statusCode, 200);
    const refreshedAccess = updatedSession.json().accessToken;
    const conflictUpgrade = await api.inject({method: 'POST', url: '/v1/me/upgrade-to-lister', remoteAddress,
      payload: {listerType: 'BROKER'}, headers: {authorization: `Bearer ${refreshedAccess}`, 'idempotency-key': upgradeKey}});
    assert.equal(conflictUpgrade.statusCode, 409);
    const me = await api.inject({method: 'GET', url: '/v1/me',
      headers: {authorization: `Bearer ${refreshedAccess}`}});
    assert.equal(me.json().role, 'LISTER');
  } finally {
    await app.close();
    await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challenges]);
    await pool.query('DELETE FROM users WHERE email IN ($1, $2)', [email, otherEmail]);
    await pool.end();
  }
});

test('each lister type upgrades once with the default badge state', async () => {
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const service = new PhoneVerification(pool);
  /** @type {string[]} */
  const users = [];
  try {
    for (const type of /** @type {const} */ (['OWNER', 'BROKER', 'DEVELOPER'])) {
      const {rows: [user]} = await pool.query(`
        INSERT INTO users (full_name, phone_e164, phone_verified_at) VALUES ('Upgrade fixture', $1, now()) RETURNING id, token_version
      `, [`+2015${randomInt(100000000).toString().padStart(8, '0')}`]);
      users.push(user.id);
      const result = await service.upgrade(user, type);
      assert.equal(result.role, 'LISTER');
      const repeated = await service.upgrade(user, type);
      assert.equal(repeated.id, result.id);
      const {rows: [persisted]} = await pool.query('SELECT lister_type, is_verified_badge, token_version FROM users WHERE id = $1', [user.id]);
      assert.deepEqual(persisted, {lister_type: type, is_verified_badge: false, token_version: 1});
    }
  } finally {
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
    await pool.end();
  }
});
