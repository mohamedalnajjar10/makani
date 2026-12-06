import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {Writable} from 'node:stream';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {deliverNextOtp} from './src/modules/identity/index.mjs';
import {twilioSender, whatsappSender} from './src/modules/identity/otp-providers.mjs';

test('logs and error responses never leak passwords, OTPs, tokens, provider secrets or full phone numbers', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const email = `${randomUUID()}@example.test`;
  const password = `SecretPass-${randomBytes(12).toString('hex')}`;
  const wrongPassword = `WrongPass-${randomBytes(12).toString('hex')}`;
  const phone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
  const metaSecret = `meta-secret-${randomBytes(12).toString('hex')}`;
  const twilioKey = `SK-${randomBytes(8).toString('hex')}`;
  const twilioSecret = `tw-secret-${randomBytes(12).toString('hex')}`;

  /** @type {string[]} */
  const logChunks = [];
  const loggerStream = new Writable({
    write(chunk, _encoding, callback) {
      logChunks.push(chunk.toString('utf8'));
      callback();
    },
  });

  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp({loggerStream});
  /** @type {string[]} */
  const challengeIds = [];
  /** @type {string[]} */
  const observedErrorBodies = [];
  /** @type {string[]} */
  const secretsToCheck = [password, wrongPassword, phone, metaSecret, twilioKey, twilioSecret];

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    const remoteAddress = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

    const regKey = randomUUID();
    const reg = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress,
      headers: {'idempotency-key': regKey}, payload: {email, password, fullName: 'Privacy Check'}});
    assert.equal(reg.statusCode, 201);

    // Rejected conflict registration & invalid password login
    const dupReg = await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress,
      headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Privacy Check'}});
    assert.equal(dupReg.statusCode, 409);
    observedErrorBodies.push(dupReg.body);

    const badLogin = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress,
      payload: {email, password: wrongPassword}});
    assert.equal(badLogin.statusCode, 401);
    observedErrorBodies.push(badLogin.body);

    const okLogin = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress,
      payload: {email, password}});
    assert.equal(okLogin.statusCode, 200);
    const {accessToken, refreshToken} = okLogin.json();
    secretsToCheck.push(accessToken, refreshToken);

    // Trigger structured Pino log lines carrying sensitive fields to verify redaction serializers.
    api.log.error({
      req: {method: 'POST', url: `/v1/auth/otp/request?phone=${phone}`, headers: {authorization: `Bearer ${accessToken}`, cookie: `makani_refresh=${refreshToken}`}},
      body: {password, phone, refreshToken, accessToken, code: '987654', secret: metaSecret, apiSecret: twilioSecret},
      err: Object.assign(new Error(`duplicate key value violates unique constraint (${phone}) detail ${password}`), {statusCode: 500, code: '23505'}),
    }, 'simulated error log');

    const otpReq = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress,
      headers: {authorization: `Bearer ${accessToken}`}, payload: {phone}});
    assert.equal(otpReq.statusCode, 202);
    const {challengeId} = otpReq.json();
    challengeIds.push(challengeId);
    assert.equal(otpReq.body.includes(phone), false);

    // Rate-limited repeat OTP request
    const limited = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress,
      headers: {authorization: `Bearer ${accessToken}`}, payload: {phone}});
    assert.equal(limited.statusCode, 429);
    observedErrorBodies.push(limited.body);

    /** @type {string | undefined} */
    let otpCode;
    await deliverNextOtp(pool, {async send(msg) { otpCode = msg.code; }}, challengeId);
    assert(otpCode && /^[0-9]{6}$/.test(otpCode));
    const deliveredCode = otpCode;
    secretsToCheck.push(deliveredCode);

    // Wrong OTP attempt
    const wrongOtp = await api.inject({method: 'POST', url: '/v1/auth/otp/verify', remoteAddress,
      headers: {authorization: `Bearer ${accessToken}`}, payload: {challengeId, code: deliveredCode === '000000' ? '111111' : '000000'}});
    assert.equal(wrongOtp.statusCode, 401);
    observedErrorBodies.push(wrongOtp.body);

    // Verify provider errors never include phone, OTP code, or provider credentials
    const metaFail = whatsappSender({version: 'v27.0', phoneId: '10001', token: metaSecret, template: 'otp', language: 'ar'},
      async () => new Response(`upstream error for ${phone} ${metaSecret}`, {status: 400}));
    await assert.rejects(metaFail.send({challengeId, phone, code: deliveredCode}), err => {
      const text = String(/** @type {Error} */ (err).message);
      assert(!text.includes(phone) && !text.includes(deliveredCode) && !text.includes(metaSecret));
      return true;
    });
    const smsFail = twilioSender({accountSid: 'AC123', apiKey: twilioKey, apiSecret: twilioSecret, messagingServiceSid: 'MG123'},
      async () => new Response(`twilio error ${phone} ${twilioSecret}`, {status: 500}));
    await assert.rejects(smsFail.send({challengeId, phone, code: deliveredCode}), err => {
      const text = String(/** @type {Error} */ (err).message);
      assert(!text.includes(phone) && !text.includes(deliveredCode) && !text.includes(twilioSecret) && !text.includes(twilioKey));
      return true;
    });

    const fullLogs = logChunks.join('');
    for (const secret of secretsToCheck) {
      assert.equal(fullLogs.includes(secret), false, 'Captured logs leaked a sensitive value');
      for (const body of observedErrorBodies) {
        assert.equal(body.includes(secret), false, 'Error response leaked a sensitive value');
      }
    }
    assert.equal(fullLogs.includes('987654'), false, 'Captured logs leaked simulated OTP code');
  } finally {
    await app.close();
    await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challengeIds]);
    await pool.query('DELETE FROM users WHERE email = $1', [email]);
    await pool.end();
  }
});
