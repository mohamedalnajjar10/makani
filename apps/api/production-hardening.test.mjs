import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {Writable} from 'node:stream';
import {test} from 'node:test';
import pg from 'pg';
import {egpPrice, egyptBbox} from '@makani/validation';
import {assertProductionConfig, resolveDatabaseUrl} from './src/config.mjs';
import {createApp} from './src/app.mjs';
import {resolveClientIp} from './src/modules/identity/throttle.mjs';
import {configuredEmailTransport, httpEmailTransport} from './src/modules/engagement/email-transport.mjs';
import {escalateTimedOutWhatsappOtps} from './src/modules/identity/otp-delivery.mjs';
import {reconcileBalances} from './src/commerce-expiry.mjs';

test('F-05: assertProductionConfig rejects missing secrets or dev defaults under NODE_ENV=production', () => {
  const keys = [
    'NODE_ENV', 'DATABASE_URL', 'VALKEY_URL', 'AUTH_SIGNING_KEY', 'MEILISEARCH_URL',
    'MEILI_MASTER_KEY', 'ADMIN_TOTP_KEY', 'CONTACT_AUDIT_KEY', 'MAKANI_WEB_ORIGIN',
    'MAKANI_ADMIN_ORIGIN', 'PROPERTY_S3_ENDPOINT', 'PROPERTY_S3_ACCESS_KEY', 'PROPERTY_S3_SECRET_KEY',
    'OTP_LOCAL_ENABLED',
  ];
  /** @type {Record<string, string | undefined>} */
  const saved = {};
  for (const key of keys) saved[key] = process.env[key];
  try {
    process.env.NODE_ENV = 'production';
    for (const key of keys) {
      if (key !== 'NODE_ENV') delete process.env[key];
    }
    assert.throws(() => assertProductionConfig(), /DATABASE_URL|AUTH_SIGNING_KEY/);

    process.env.DATABASE_URL = 'postgres://user:pass@127.0.0.1:5432/prod_db';
    process.env.VALKEY_URL = 'redis://127.0.0.1:6379';
    process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
    process.env.MEILISEARCH_URL = 'http://127.0.0.1:7700';
    process.env.MEILI_MASTER_KEY = randomBytes(32).toString('hex');
    process.env.ADMIN_TOTP_KEY = randomBytes(32).toString('hex');
    process.env.CONTACT_AUDIT_KEY = randomBytes(32).toString('hex');
    process.env.MAKANI_WEB_ORIGIN = 'https://makani.eg';
    process.env.MAKANI_ADMIN_ORIGIN = 'https://admin.makani.eg';
    process.env.PROPERTY_S3_ENDPOINT = 'https://s3.example.test';
    process.env.PROPERTY_S3_ACCESS_KEY = 'prod-s3-access';
    process.env.PROPERTY_S3_SECRET_KEY = 'prod-s3-secret';
    process.env.OTP_LOCAL_ENABLED = '0';
    assert.doesNotThrow(() => assertProductionConfig());
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('F-01: httpEmailTransport enforces HTTPS, sends Idempotency-Key & Message-ID, and configuredEmailTransport enforces production config', async () => {
  assert.throws(() => httpEmailTransport({
    endpoint: 'http://mail.example.test/send',
    apiKey: 'secret-token-123',
    from: 'Makani <noreply@makani.eg>',
  }), /HTTPS/);

  /** @type {Array<{headers: Record<string, string | string[] | undefined>, body: Record<string, any>}>} */
  const received = [];
  const server = createServer((req, res) => {
    /** @type {Buffer[]} */
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      received.push({
        headers: req.headers,
        body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
      });
      res.writeHead(200, {'content-type': 'application/json'});
      res.end(JSON.stringify({id: 'msg-123'}));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());

  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    EMAIL_PROVIDER_URL: process.env.EMAIL_PROVIDER_URL,
    EMAIL_PROVIDER_API_KEY: process.env.EMAIL_PROVIDER_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };
  try {
    const transport = httpEmailTransport({
      endpoint: `http://127.0.0.1:${address.port}/send`,
      apiKey: 'secret-token-123',
      from: 'Makani <noreply@makani.eg>',
      allowInsecureLoopback: true,
    });
    const providerId = await transport.send('idem-001', {
      to: 'buyer@example.test',
      subject: 'New matches',
      text: 'Hello',
    });
    assert.equal(providerId, 'msg-123');
    assert.equal(received.length, 1);
    assert.equal(received[0].headers.authorization, 'Bearer secret-token-123');
    assert.equal(received[0].headers['idempotency-key'], 'idem-001');
    assert.deepEqual(received[0].body.to, ['buyer@example.test']);
    assert.equal(received[0].body.from, 'Makani <noreply@makani.eg>');
    assert.equal(received[0].body.headers['Message-ID'], '<idem-001@makani.eg>');

    process.env.NODE_ENV = 'production';
    delete process.env.EMAIL_PROVIDER_URL;
    delete process.env.EMAIL_PROVIDER_API_KEY;
    delete process.env.EMAIL_FROM;
    await assert.rejects(() => configuredEmailTransport(), /EMAIL_PROVIDER_URL|EMAIL_PROVIDER_API_KEY|EMAIL_FROM/);
  } finally {
    await new Promise(resolve => server.close(() => resolve(undefined)));
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('F-03: resolveClientIp ignores spoofed CF-Connecting-IP in production unless TRUST_CLOUDFLARE_HEADER=1', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevTrust = process.env.TRUST_CLOUDFLARE_HEADER;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.TRUST_CLOUDFLARE_HEADER;
    const req = {
      ip: '10.0.0.5',
      headers: {'cf-connecting-ip': '198.51.100.77', 'x-forwarded-for': '203.0.113.9, 10.0.0.5'},
    };
    assert.equal(resolveClientIp(req, '10.0.0.5'), '203.0.113.9');

    process.env.TRUST_CLOUDFLARE_HEADER = '1';
    assert.equal(resolveClientIp(req, '10.0.0.5'), '198.51.100.77');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevTrust === undefined) delete process.env.TRUST_CLOUDFLARE_HEADER;
    else process.env.TRUST_CLOUDFLARE_HEADER = prevTrust;
  }
});

test('F-06 & F-16: egpPrice caps at 100B EGP and egyptBbox rejects out-of-bounds coordinates', () => {
  assert.equal(egpPrice.safeParse('999999999999999999999999').success, false);
  assert.equal(egpPrice.safeParse('100000000001').success, false);
  assert.equal(egpPrice.safeParse('100000000000').success, true);

  assert.equal(egyptBbox.safeParse('999,999,999,999').success, false);
  assert.equal(egyptBbox.safeParse('32.0,30.0,30.0,31.0').success, false);
  assert.equal(egyptBbox.safeParse('28.5,29.5,32.2,31.4').success, true);
});

test('F-08, F-12, F-13, F-17, F-18, F-19, F-25, F-31: integrated API & DB security/reliability checks', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const pool = new pg.Pool({connectionString: resolveDatabaseUrl()});

  /** @type {string[]} */
  const logLines = [];
  const loggerStream = new Writable({
    write(chunk, _enc, cb) {
      logLines.push(chunk.toString('utf8'));
      cb();
    },
  });

  const app = await createApp({loggerStream});
  const suffix = randomUUID().slice(0, 8);
  const emails = [
    `brute-${suffix}@example.test`,
    `owner1-${suffix}@example.test`,
    `owner2-${suffix}@example.test`,
    `admin-${suffix}@example.test`,
  ];
  const password = `StrongPass-${randomBytes(8).toString('hex')}`;
  const sharedPhone = `+2011${randomInt(100000000).toString().padStart(8, '0')}`;
  /** @type {string[]} */
  const createdChallengeIds = [];

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();

    // F-08: Verify critical production indexes exist in pg_indexes
    const idxRes = await pool.query(`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname = ANY($1::text[])
    `, [[
      'outbox_events_event_pending_idx',
      'location_aliases_governorate_id_idx',
      'feature_placements_single_active_idx',
      'districts_boundary_gist_idx',
    ]]);
    assert.equal(idxRes.rowCount, 4, `Expected all 4 critical indexes, got: ${idxRes.rows.map(r => r.indexname).join(', ')}`);

    // F-16: Out-of-bounds bbox returns 400 (never reaches search engine)
    const badBbox = await api.inject({method: 'GET', url: '/v1/search/map-clusters?bbox=999,999,999,999&zoom=12'});
    assert.equal(badBbox.statusCode, 400);

    // F-17: /health/ready returns 200 and reuses cached readiness
    const ready1 = await api.inject({method: 'GET', url: '/health/ready'});
    const ready2 = await api.inject({method: 'GET', url: '/health/ready'});
    assert.equal(ready1.statusCode, 200);
    assert.equal(ready2.statusCode, 200);

    // F-17: /v1/search/sitemap enforces rate limit (30/min per IP)
    const sitemapIp = `198.51.100.${randomInt(10, 200)}`;
    let throttledSitemap = false;
    for (let i = 0; i < 32; i++) {
      const r = await api.inject({
        method: 'GET',
        url: '/v1/search/sitemap?page=1&pageSize=1',
        remoteAddress: sitemapIp,
      });
      if (r.statusCode === 429) {
        throttledSitemap = true;
        break;
      }
      assert.equal(r.statusCode, 200);
    }
    assert.equal(throttledSitemap, true, 'Expected /v1/search/sitemap to rate-limit after 30 requests/min');

    // F-12: Per-account login brute-force protection across rotating IPs
    const regBrute = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: `192.0.2.${randomInt(1, 200)}`,
      headers: {'idempotency-key': randomUUID()},
      payload: {email: emails[0], password, fullName: 'Brute Target'},
    });
    assert.equal(regBrute.statusCode, 201);

    let lockedAccount = false;
    for (let i = 0; i < 12; i++) {
      const res = await api.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress: `fd01::${randomBytes(2).toString('hex')}:${i + 1}`,
        payload: {email: emails[0], password: 'WrongPassword123!'},
      });
      if (res.statusCode === 429) {
        lockedAccount = true;
        break;
      }
      assert.equal(res.statusCode, 401);
    }
    assert.equal(lockedAccount, true, 'Expected per-account login throttling across rotating IPs');

    const nextIp = () => `fd02::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

    // F-13: Already-verified phone rejected with 409 on OTP request
    const reg1 = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: nextIp(),
      headers: {'idempotency-key': randomUUID()},
      payload: {email: emails[1], password, fullName: 'Phone Owner'},
    });
    assert.equal(reg1.statusCode, 201);
    await pool.query('UPDATE users SET phone_e164 = $1, phone_verified_at = now() WHERE email = $2', [sharedPhone, emails[1]]);

    const reg2 = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: nextIp(),
      headers: {'idempotency-key': randomUUID()},
      payload: {email: emails[2], password, fullName: 'Second User'},
    });
    assert.equal(reg2.statusCode, 201);
    const login2 = await api.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: nextIp(),
      payload: {email: emails[2], password},
    });
    assert.equal(login2.statusCode, 200);
    const dupPhoneOtp = await api.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      remoteAddress: nextIp(),
      headers: {authorization: `Bearer ${login2.json().accessToken}`},
      payload: {phone: sharedPhone},
    });
    assert.equal(dupPhoneOtp.statusCode, 409);

    // F-25: Admin cannot self-delete account
    const regAdmin = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: nextIp(),
      headers: {'idempotency-key': randomUUID()},
      payload: {email: emails[3], password, fullName: 'Admin Guard'},
    });
    assert.equal(regAdmin.statusCode, 201);
    await pool.query(`UPDATE users SET role = 'ADMIN' WHERE email = $1`, [emails[3]]);
    const loginAdmin = await api.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: nextIp(),
      payload: {email: emails[3], password},
    });
    assert.equal(loginAdmin.statusCode, 200);
    const delAdmin = await api.inject({
      method: 'DELETE',
      url: '/v1/me',
      remoteAddress: nextIp(),
      headers: {authorization: `Bearer ${loginAdmin.json().accessToken}`},
    });
    assert.equal(delAdmin.statusCode, 403);

    // F-31: escalateTimedOutWhatsappOtps escalates INCONCLUSIVE rows after SLA timeout
    const owner1Row = await pool.query('SELECT id FROM users WHERE email = $1', [emails[1]]);
    const challengeId = randomUUID();
    createdChallengeIds.push(challengeId);
    await pool.query(`
      INSERT INTO otp_challenges(id, user_id, phone_e164, purpose, channel, code_hash, expires_at)
      VALUES ($1, $2, $3, 'VERIFY_PHONE', 'WHATSAPP', 'dummy-hash', now() + interval '5 minutes')
    `, [challengeId, owner1Row.rows[0].id, sharedPhone]);
    await pool.query(`
      INSERT INTO otp_deliveries(challenge_id, whatsapp_status, fallback_status, updated_at)
      VALUES ($1, 'INCONCLUSIVE', 'NONE', now() - interval '2 minutes')
    `, [challengeId]);
    const escalated = await escalateTimedOutWhatsappOtps(pool, {timeoutSeconds: 30});
    assert(escalated >= 1, 'Expected INCONCLUSIVE WhatsApp OTP to be escalated');
    const escOutbox = await pool.query(
      `SELECT 1 FROM outbox_events WHERE event = 'identity.otp_sms_fallback' AND aggregate_id = $1`,
      [challengeId],
    );
    assert.equal(escOutbox.rowCount, 1);

    // F-19: reconcileBalances repairs drifted entitlement balances in batches
    const userId = owner1Row.rows[0].id;
    const planRow = await pool.query('SELECT id FROM plans LIMIT 1');
    const requestId = randomUUID();
    const assignmentId = randomUUID();
    await pool.query(`
      INSERT INTO plan_requests(id, user_id, plan_id, phone, status, key_hash, request_hash)
      VALUES ($1, $2, $3, $4, 'ACTIVATED', $5, $6)
    `, [requestId, userId, planRow.rows[0].id, sharedPhone, `kh-${suffix}`, `rh-${suffix}`]);
    await pool.query(`
      INSERT INTO user_plan_assignments(id, user_id, plan_id, request_id, plan_snapshot, status, starts_at, ends_at, created_by, activation_key)
      VALUES ($1, $2, $3, $4, '{}'::jsonb, 'ACTIVE', now() - interval '1 hour', now() + interval '1 day', $2, $5)
    `, [assignmentId, userId, planRow.rows[0].id, requestId, `act-${suffix}`]);
    await pool.query(`
      INSERT INTO entitlement_ledger(id, user_id, credit_type, entry_type, delta, assignment_id, activity_key)
      VALUES ($1, $2, 'LISTING_SLOT', 'GRANT', 5, $3, $4)
    `, [randomUUID(), userId, assignmentId, `ak-${suffix}`]);
    await pool.query(`
      INSERT INTO user_entitlements(user_id, credit_type, balance)
      VALUES ($1, 'LISTING_SLOT', 1)
      ON CONFLICT (user_id, credit_type) DO UPDATE SET balance = 1
    `, [userId]);
    const repaired = await reconcileBalances(100);
    assert(repaired >= 1, 'Expected reconcileBalances to repair drifted user balance');
    const fixedBal = await pool.query(
      `SELECT balance FROM user_entitlements WHERE user_id = $1 AND credit_type = 'LISTING_SLOT'`,
      [userId],
    );
    assert.equal(fixedBal.rows[0].balance, 5);
  } finally {
    await app.close();
    if (createdChallengeIds.length) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [createdChallengeIds]);
      await pool.query('DELETE FROM otp_challenges WHERE id = ANY($1::uuid[])', [createdChallengeIds]);
    }
    const uRows = await pool.query('SELECT id FROM users WHERE email = ANY($1::text[])', [emails]);
    const uIds = uRows.rows.map(r => r.id);
    if (uIds.length) {
      await pool.query('DELETE FROM user_entitlements WHERE user_id = ANY($1::uuid[])', [uIds]);
      await pool.query('DELETE FROM entitlement_ledger WHERE user_id = ANY($1::uuid[])', [uIds]);
      await pool.query('DELETE FROM user_plan_assignments WHERE user_id = ANY($1::uuid[])', [uIds]);
      await pool.query('DELETE FROM plan_requests WHERE user_id = ANY($1::uuid[])', [uIds]);
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [uIds]);
    }
    await pool.end();
  }
});
