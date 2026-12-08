import assert from 'node:assert/strict';
import {createHmac, randomBytes, randomInt, randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {
  deliverNextOtp, deliverNextSmsFallback, escalateTimedOutWhatsappOtps, IdentityThrottle,
  recordWhatsappDeliveryStatus, resolveClientIp,
} from './src/modules/identity/index.mjs';
import {requireOtpDelivery, twilioSender, whatsappSender} from './src/modules/identity/otp-providers.mjs';
import {PhoneVerification} from './src/modules/identity/phone.mjs';

const metaSettings = {version: 'v27.0', phoneId: '10001', token: 'fixture-token', template: 'makani_otp', language: 'ar'};
const twilioSettings = {accountSid: 'ACfixture', apiKey: 'SKfixture', apiSecret: 'fixture-secret', messagingServiceSid: 'MGfixture'};

/** @param {string} body @param {string} secret */
function signWebhook(body, secret) {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

/** @param {string} messageId @param {'sent' | 'delivered' | 'read' | 'failed'} status */
function statusWebhook(messageId, status) {
  return {entry: [{changes: [{value: {statuses: [{id: messageId, status}]}}]}]};
}

test('OTP delivery state machine handles direct rejection, post-acceptance failure, timeout, duplicates, and expiry without duplicate SMS', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const webhookSecret = randomBytes(24).toString('hex');
  process.env.WHATSAPP_APP_SECRET = webhookSecret;
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const phoneService = new PhoneVerification(pool);
  const app = await createApp();
  /** @type {string[]} */
  const userIds = [];
  /** @type {string[]} */
  const challengeIds = [];

  async function newChallenge() {
    const {rows: [user]} = await pool.query("INSERT INTO users (full_name) VALUES ('OTP Fallback Fixture') RETURNING id, token_version");
    userIds.push(user.id);
    const phone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
    const challenge = await phoneService.request(user, phone, 'live');
    challengeIds.push(challenge.challengeId);
    return {user, phone, challengeId: challenge.challengeId};
  }

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();

    // 1. Direct WhatsApp 4xx rejection -> SMS fallback queued & sent strictly once.
    const direct = await newChallenge();
    let directSms = 0;
    const directSmsSender = twilioSender(twilioSettings, async () => { directSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(null, {status: 400})),
      sms: directSmsSender,
    }, direct.challengeId);
    assert.equal(await deliverNextSmsFallback(pool, directSmsSender, direct.challengeId), true);
    assert.equal(await deliverNextSmsFallback(pool, directSmsSender, direct.challengeId), false);
    assert.equal(directSms, 1);
    const directRow = (await pool.query('SELECT whatsapp_status, fallback_status, fallback_reason FROM otp_deliveries WHERE challenge_id = $1', [direct.challengeId])).rows[0];
    assert.deepEqual(directRow, {whatsapp_status: 'REJECTED', fallback_status: 'SUBMITTED', fallback_reason: 'WHATSAPP_REJECTED'});

    // 2. Inconclusive WhatsApp 503 -> marked INCONCLUSIVE, distinct from accepted/rejected, zero SMS sent.
    const inconclusive = await newChallenge();
    let incSms = 0;
    const incSmsSender = twilioSender(twilioSettings, async () => { incSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(null, {status: 503})),
      sms: incSmsSender,
    }, inconclusive.challengeId);
    assert.equal(await deliverNextSmsFallback(pool, incSmsSender, inconclusive.challengeId), false);
    assert.equal(incSms, 0);
    const incRow = (await pool.query('SELECT whatsapp_status, fallback_status FROM otp_deliveries WHERE challenge_id = $1', [inconclusive.challengeId])).rows[0];
    assert.deepEqual(incRow, {whatsapp_status: 'INCONCLUSIVE', fallback_status: 'NONE'});

    // 3. Accepted -> Webhook delivered -> duplicate delivered & late failed produce zero SMS.
    const ok = await newChallenge();
    const okWamid = `wamid.${randomUUID()}`;
    let okSms = 0;
    const okSmsSender = twilioSender(twilioSettings, async () => { okSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(JSON.stringify({messages: [{id: okWamid}]}), {status: 200})),
      sms: okSmsSender,
    }, ok.challengeId);
    const okPayload = JSON.stringify(statusWebhook(okWamid, 'delivered'));
    assert.equal((await api.inject({method: 'POST', url: '/v1/webhooks/whatsapp',
      headers: {'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + '0'.repeat(64)}, payload: okPayload})).statusCode, 401);
    assert.equal((await api.inject({method: 'POST', url: '/v1/webhooks/whatsapp',
      headers: {'content-type': 'application/json', 'x-hub-signature-256': signWebhook(okPayload, webhookSecret)}, payload: okPayload})).statusCode, 204);
    assert.deepEqual(await recordWhatsappDeliveryStatus(pool, {messageId: okWamid, status: 'delivered'}), {handled: true, outcome: 'delivered'});
    assert.deepEqual(await recordWhatsappDeliveryStatus(pool, {messageId: okWamid, status: 'failed'}), {handled: true, outcome: 'already_delivered'});
    assert.equal(await deliverNextSmsFallback(pool, okSmsSender, ok.challengeId), false);
    assert.equal(okSms, 0);

    // 4. Accepted -> Post-acceptance webhook failed -> duplicate webhook & concurrent workers send strictly ONE SMS.
    const failed = await newChallenge();
    const failedWamid = `wamid.${randomUUID()}`;
    let failedSms = 0;
    const failedSmsSender = twilioSender(twilioSettings, async () => { failedSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(JSON.stringify({messages: [{id: failedWamid}]}), {status: 200})),
      sms: failedSmsSender,
    }, failed.challengeId);
    const failBody = JSON.stringify(statusWebhook(failedWamid, 'failed'));
    const failCalls = await Promise.all([
      api.inject({method: 'POST', url: '/v1/webhooks/whatsapp',
        headers: {'content-type': 'application/json', 'x-hub-signature-256': signWebhook(failBody, webhookSecret)}, payload: failBody}),
      api.inject({method: 'POST', url: '/v1/webhooks/whatsapp',
        headers: {'content-type': 'application/json', 'x-hub-signature-256': signWebhook(failBody, webhookSecret)}, payload: failBody}),
    ]);
    assert.deepEqual(failCalls.map(r => r.statusCode), [204, 204]);
    await Promise.all([
      deliverNextSmsFallback(pool, failedSmsSender, failed.challengeId),
      deliverNextSmsFallback(pool, failedSmsSender, failed.challengeId),
    ]);
    assert.equal(failedSms, 1);
    const failRow = (await pool.query('SELECT whatsapp_status, fallback_status, fallback_reason FROM otp_deliveries WHERE challenge_id = $1', [failed.challengeId])).rows[0];
    assert.deepEqual(failRow, {whatsapp_status: 'FAILED', fallback_status: 'SUBMITTED', fallback_reason: 'WHATSAPP_DELIVERY_FAILED'});

    // 5. Accepted -> 30s timeout escalation -> concurrent escalation workers + late webhook send strictly ONE SMS.
    const timedOut = await newChallenge();
    const timeoutWamid = `wamid.${randomUUID()}`;
    let timeoutSms = 0;
    const timeoutSmsSender = twilioSender(twilioSettings, async () => { timeoutSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(JSON.stringify({messages: [{id: timeoutWamid}]}), {status: 200})),
      sms: timeoutSmsSender,
    }, timedOut.challengeId);
    await pool.query("UPDATE otp_deliveries SET whatsapp_accepted_at = now() - interval '35 seconds' WHERE challenge_id = $1", [timedOut.challengeId]);
    const escalated = await Promise.all([
      escalateTimedOutWhatsappOtps(pool, {timeoutSeconds: 30, challengeId: timedOut.challengeId}),
      escalateTimedOutWhatsappOtps(pool, {timeoutSeconds: 30, challengeId: timedOut.challengeId}),
    ]);
    assert.equal(escalated[0] + escalated[1], 1);
    assert.deepEqual(await recordWhatsappDeliveryStatus(pool, {messageId: timeoutWamid, status: 'failed'}), {handled: true, outcome: 'duplicate_ignored'});
    assert.equal(await deliverNextSmsFallback(pool, timeoutSmsSender, timedOut.challengeId), true);
    assert.equal(await deliverNextSmsFallback(pool, timeoutSmsSender, timedOut.challengeId), false);
    assert.equal(timeoutSms, 1);

    // 6. Delayed 'delivered' arrives after timeout queued fallback but before SMS worker runs -> zero SMS.
    const delayed = await newChallenge();
    const delayedWamid = `wamid.${randomUUID()}`;
    let delayedSms = 0;
    const delayedSmsSender = twilioSender(twilioSettings, async () => { delayedSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(JSON.stringify({messages: [{id: delayedWamid}]}), {status: 200})),
      sms: delayedSmsSender,
    }, delayed.challengeId);
    await pool.query("UPDATE otp_deliveries SET whatsapp_accepted_at = now() - interval '35 seconds' WHERE challenge_id = $1", [delayed.challengeId]);
    assert.equal(await escalateTimedOutWhatsappOtps(pool, {timeoutSeconds: 30, challengeId: delayed.challengeId}), 1);
    assert.deepEqual(await recordWhatsappDeliveryStatus(pool, {messageId: delayedWamid, status: 'delivered'}), {handled: true, outcome: 'delivered'});
    assert.equal(await deliverNextSmsFallback(pool, delayedSmsSender, delayed.challengeId), true);
    assert.equal(delayedSms, 0);

    // 7. Challenge expires before timeout/failed webhook -> skipped, zero SMS.
    const expired = await newChallenge();
    const expiredWamid = `wamid.${randomUUID()}`;
    let expiredSms = 0;
    const expiredSmsSender = twilioSender(twilioSettings, async () => { expiredSms++; return new Response(null, {status: 201}); });
    await deliverNextOtp(pool, {
      whatsapp: whatsappSender(metaSettings, async () => new Response(JSON.stringify({messages: [{id: expiredWamid}]}), {status: 200})),
      sms: expiredSmsSender,
    }, expired.challengeId);
    await pool.query("UPDATE otp_challenges SET expires_at = now() - interval '1 second' WHERE id = $1", [expired.challengeId]);
    assert.deepEqual(await recordWhatsappDeliveryStatus(pool, {messageId: expiredWamid, status: 'failed'}), {handled: true, outcome: 'challenge_inactive'});
    assert.equal(await deliverNextSmsFallback(pool, expiredSmsSender, expired.challengeId), false);
    assert.equal(expiredSms, 0);
  } finally {
    delete process.env.WHATSAPP_APP_SECRET;
    await app.close();
    await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challengeIds]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await pool.end();
  }
});

test('Valkey throttle respects trusted proxy IPs, fails closed on outage, and Turnstile enforces configured delivery', async () => {
  // Trusted proxy IP extraction vs spoofing
  assert.equal(resolveClientIp({ip: '198.51.100.10', headers: {'x-forwarded-for': '203.0.113.5'}}, '127.0.0.1'), '198.51.100.10');
  assert.equal(resolveClientIp({ip: '127.0.0.1', headers: {'x-forwarded-for': '203.0.113.5'}}, '127.0.0.1'), '203.0.113.5');
  assert.equal(resolveClientIp({ip: '::ffff:127.0.0.1', headers: {'cf-connecting-ip': '203.0.113.9'}}, '127.0.0.1'), '203.0.113.9');
  assert.equal(resolveClientIp({ip: '127.0.0.1', headers: {'x-forwarded-for': '198.51.100.1, 203.0.113.7, 127.0.0.1'}}, '127.0.0.1'), '203.0.113.7');

  // Valkey outage fails closed with 503
  const savedValkey = process.env.VALKEY_URL;
  process.env.VALKEY_URL = 'redis://127.0.0.1:1';
  const brokenThrottle = new IdentityThrottle();
  try {
    await assert.rejects(brokenThrottle.check('outage-test', '203.0.113.1', 5, 60), {status: 503});
  } finally {
    brokenThrottle.onModuleDestroy();
    if (savedValkey === undefined) delete process.env.VALKEY_URL;
    else process.env.VALKEY_URL = savedValkey;
  }

  // Turnstile enforcement in configured environment (local stub server, never live delivery)
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    OTP_LOCAL_ENABLED: process.env.OTP_LOCAL_ENABLED,
    OTP_DELIVERY_ENABLED: process.env.OTP_DELIVERY_ENABLED,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    TURNSTILE_HOSTNAME: process.env.TURNSTILE_HOSTNAME,
    TURNSTILE_VERIFY_URL: process.env.TURNSTILE_VERIFY_URL,
  };
  let turnstileResponse = {success: true, hostname: 'makani.test', action: 'verify-phone'};
  const stub = createServer((req, res) => {
    res.writeHead(200, {'content-type': 'application/json'});
    res.end(JSON.stringify(turnstileResponse));
  });
  await new Promise(resolve => stub.listen(0, '127.0.0.1', () => resolve(undefined)));
  const addr = /** @type {import('node:net').AddressInfo} */ (stub.address());
  try {
    process.env.NODE_ENV = 'test';
    delete process.env.OTP_LOCAL_ENABLED;
    process.env.OTP_DELIVERY_ENABLED = '1';
    process.env.TURNSTILE_SECRET_KEY = 'fixture-turnstile-secret';
    process.env.TURNSTILE_HOSTNAME = 'makani.test';
    process.env.TURNSTILE_VERIFY_URL = `http://127.0.0.1:${addr.port}/siteverify`;

    await assert.rejects(requireOtpDelivery(undefined), {status: 401});
    turnstileResponse = {success: false, hostname: 'makani.test', action: 'verify-phone'};
    await assert.rejects(requireOtpDelivery('bad-token'), {status: 401});
    turnstileResponse = {success: true, hostname: 'evil.test', action: 'verify-phone'};
    await assert.rejects(requireOtpDelivery('wrong-host'), {status: 401});
    turnstileResponse = {success: true, hostname: 'makani.test', action: 'login'};
    await assert.rejects(requireOtpDelivery('wrong-action'), {status: 401});
    turnstileResponse = {success: true, hostname: 'makani.test', action: 'verify-phone'};
    await requireOtpDelivery('valid-token');
  } finally {
    stub.close();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('OTP HTTP endpoint enforces per-account, per-prefix, and trusted-proxy IP Valkey buckets', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const savedTrusted = process.env.TRUSTED_PROXY_IPS;
  process.env.TRUSTED_PROXY_IPS = '127.0.0.1';
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const app = await createApp();
  /** @type {string[]} */
  const emails = [];
  /** @type {string[]} */
  const challengeIds = [];
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();

    /** @param {string} clientIp */
    async function createSignedInAccount(clientIp) {
      const email = `${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      emails.push(email);
      assert.equal((await api.inject({method: 'POST', url: '/v1/auth/register', remoteAddress: '127.0.0.1',
        headers: {'idempotency-key': randomUUID(), 'x-forwarded-for': clientIp},
        payload: {email, password, fullName: 'Rate limit fixture'}})).statusCode, 201);
      const login = await api.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: '127.0.0.1',
        headers: {'x-forwarded-for': clientIp}, payload: {email, password}});
      assert.equal(login.statusCode, 200);
      return login.json().accessToken;
    }

    // Two distinct web users proxied through 127.0.0.1 get separate IP buckets.
    const clientA = `198.51.100.${randomInt(1, 250)}`;
    const clientB = `203.0.113.${randomInt(1, 250)}`;
    const tokenA = await createSignedInAccount(clientA);
    const tokenB = await createSignedInAccount(clientB);
    const phoneA = `+2011${randomInt(100000000).toString().padStart(8, '0')}`;
    const phoneB = `+2012${randomInt(100000000).toString().padStart(8, '0')}`;

    const reqA = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress: '127.0.0.1',
      headers: {authorization: `Bearer ${tokenA}`, 'x-forwarded-for': clientA}, payload: {phone: phoneA}});
    assert.equal(reqA.statusCode, 202);
    challengeIds.push(reqA.json().challengeId);

    const reqB = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress: '127.0.0.1',
      headers: {authorization: `Bearer ${tokenB}`, 'x-forwarded-for': clientB}, payload: {phone: phoneB}});
    assert.equal(reqB.statusCode, 202);
    challengeIds.push(reqB.json().challengeId);

    // Exhaust 3 distinct numbers/day for account A on different phones -> 4th distinct phone rejected with 429.
    for (let i = 0; i < 2; i++) {
      const nextPhone = `+2015${randomInt(100000000).toString().padStart(8, '0')}`;
      const res = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress: '127.0.0.1',
        headers: {authorization: `Bearer ${tokenA}`, 'x-forwarded-for': clientA}, payload: {phone: nextPhone}});
      assert.equal(res.statusCode, 202);
      challengeIds.push(res.json().challengeId);
    }
    const fourthPhone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
    const overDistinct = await api.inject({method: 'POST', url: '/v1/auth/otp/request', remoteAddress: '127.0.0.1',
      headers: {authorization: `Bearer ${tokenA}`, 'x-forwarded-for': clientA}, payload: {phone: fourthPhone}});
    assert.equal(overDistinct.statusCode, 429);
  } finally {
    if (savedTrusted === undefined) delete process.env.TRUSTED_PROXY_IPS;
    else process.env.TRUSTED_PROXY_IPS = savedTrusted;
    await app.close();
    await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challengeIds]);
    await pool.query('DELETE FROM users WHERE email = ANY($1::citext[])', [emails]);
    await pool.end();
  }
});
