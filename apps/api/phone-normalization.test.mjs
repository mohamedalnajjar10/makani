import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';

test('API endpoints accept and normalize Egyptian phone numbers without +20 and reject invalid numbers', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.OTP_LOCAL_ENABLED = '1';
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  });
  const app = await createApp();
  const ownerEmail = `phone-owner-${randomUUID()}@example.test`;
  const seekerEmail = `phone-seeker-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const remoteAddress = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
  /** @type {string[]} */
  const challengeIds = [];
  /** @type {string | null} */
  let propertyId = null;
  /** @type {string | null} */
  let viewingId = null;
  /** @type {string | null} */
  let planRequestId = null;
  /** @type {string | null} */
  let compoundLeadId = null;
  /** @type {string[]} */
  const userIds = [];

  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();

    // Register & log in seeker + owner
    const regSeeker = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress,
      headers: {'idempotency-key': randomUUID()},
      payload: {email: seekerEmail, password, fullName: 'Phone Norm Seeker'},
    });
    assert.equal(regSeeker.statusCode, 201);
    const seekerId = regSeeker.json().id;
    userIds.push(seekerId);

    const regOwner = await api.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress,
      headers: {'idempotency-key': randomUUID()},
      payload: {email: ownerEmail, password, fullName: 'Phone Norm Owner'},
    });
    assert.equal(regOwner.statusCode, 201);
    const ownerId = regOwner.json().id;
    userIds.push(ownerId);
    const ownerPhone = `+2010${randomInt(10000000, 99999999)}`;
    await pool.query(
      "UPDATE users SET role = 'LISTER', lister_type = 'OWNER', phone_e164 = $2, phone_verified_at = now() WHERE id = $1",
      [ownerId, ownerPhone],
    );

    const seekerToken = (await api.inject({
      method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email: seekerEmail, password},
    })).json().accessToken;
    const ownerToken = (await api.inject({
      method: 'POST', url: '/v1/auth/login', remoteAddress, payload: {email: ownerEmail, password},
    })).json().accessToken;

    // 1. POST /v1/auth/otp/request: accepts local 010... and rejects invalid 013... / non-Egyptian
    const badOtp = await api.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      remoteAddress,
      headers: {authorization: `Bearer ${seekerToken}`},
      payload: {phone: '+966501234567'},
    });
    assert.equal(badOtp.statusCode, 400);

    const localDigits = String(randomInt(10000000, 99999999));
    const okOtp = await api.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      remoteAddress,
      headers: {authorization: `Bearer ${seekerToken}`},
      payload: {phone: `010 ${localDigits.slice(0, 4)}-${localDigits.slice(4)}`},
    });
    assert.equal(okOtp.statusCode, 202);
    const challengeId = okOtp.json().challengeId;
    challengeIds.push(challengeId);
    const {rows: [storedChallenge]} = await pool.query('SELECT phone_e164 FROM otp_challenges WHERE id = $1', [challengeId]);
    assert.equal(storedChallenge.phone_e164, `+2010${localDigits}`);

    // 2. POST /v1/properties/:id/viewing-requests: accepts local 012... without +20 & rejects 014...
    const propId = randomUUID();
    const revId = randomUUID();
    const ref = `EG-${randomInt(500000, 999999)}9`;
    const {rows: [area]} = await pool.query(
      "SELECT g.id AS gov_id, c.id AS city_id FROM governorates g JOIN cities c ON c.governorate_id = g.id WHERE g.slug = 'cairo' ORDER BY c.id LIMIT 1",
    );
    const {rows: [cat]} = await pool.query("SELECT id FROM categories WHERE slug = 'apartments' LIMIT 1");
    await pool.query(
      "INSERT INTO properties (id, owner_id, ref, category_id, purpose, status, version) VALUES ($1, $2, $3, $4, 'SALE', 'DRAFT', 2)",
      [propId, ownerId, ref, cat.id],
    );
    await pool.query(
      `INSERT INTO property_revisions (id, property_id, state, content, public_location, price_egp, content_hash)
       VALUES ($1, $2, 'APPROVED', $3::jsonb, $4::jsonb, 2500000, $5)`,
      [
        revId,
        propId,
        JSON.stringify({title: 'شقة اختبار تطبيع الهاتف', description: 'وصف اختبار كافٍ للمعاينة.', priceEgp: '2500000', areaSqm: 120, payment: 'CASH', location: {governorateId: area.gov_id, cityId: area.city_id, precision: 'AREA_ONLY'}, attributes: {}, amenities: []}),
        JSON.stringify({precision: 'AREA_ONLY', areaIds: [area.gov_id, area.city_id], point: null}),
        `phone-norm-${ref}`,
      ],
    );
    await pool.query(
      "UPDATE properties SET status = 'PUBLISHED', live_revision_id = $2, expires_at = now() + interval '30 days' WHERE id = $1",
      [propId, revId],
    );
    propertyId = propId;

    const slot = new Date(Date.now() + 86_400_000).toISOString();
    const badViewing = await api.inject({
      method: 'POST',
      url: `/v1/properties/${propId}/viewing-requests`,
      remoteAddress,
      headers: {authorization: `Bearer ${seekerToken}`, 'idempotency-key': randomUUID()},
      payload: {slots: [slot], contactPhone: '01412345678'},
    });
    assert.equal(badViewing.statusCode, 400);

    const okViewing = await api.inject({
      method: 'POST',
      url: `/v1/properties/${propId}/viewing-requests`,
      remoteAddress,
      headers: {authorization: `Bearer ${seekerToken}`, 'idempotency-key': randomUUID()},
      payload: {slots: [slot], contactPhone: '012 3456-7890'},
    });
    assert.equal(okViewing.statusCode, 201);
    viewingId = okViewing.json().id;
    assert.equal(okViewing.json().contactPhone, '+201234567890');

    // 3. POST /v1/plan-requests: accepts local 015... without +20 & rejects invalid
    const {rows: [plan]} = await pool.query("SELECT id FROM plans WHERE code <> 'FREE' AND is_active = true ORDER BY id LIMIT 1");
    if (plan) {
      const badPlan = await api.inject({
        method: 'POST',
        url: '/v1/plan-requests',
        remoteAddress,
        headers: {authorization: `Bearer ${ownerToken}`, 'idempotency-key': randomUUID()},
        payload: {planId: plan.id, phone: '12345'},
      });
      assert.equal(badPlan.statusCode, 400);

      const okPlan = await api.inject({
        method: 'POST',
        url: '/v1/plan-requests',
        remoteAddress,
        headers: {authorization: `Bearer ${ownerToken}`, 'idempotency-key': randomUUID()},
        payload: {planId: plan.id, phone: '01598765432'},
      });
      assert.equal(okPlan.statusCode, 201);
      planRequestId = okPlan.json().id;
      const {rows: [storedPlanReq]} = await pool.query('SELECT phone FROM plan_requests WHERE id = $1', [planRequestId]);
      assert.equal(storedPlanReq.phone, '+201598765432');
    }

    // 4. POST /v1/compounds/:id/leads: accepts Arabic digits ٠١١... without +20 & rejects non-Egyptian
    const {rows: [compound]} = await pool.query('SELECT id FROM compounds WHERE is_active = true ORDER BY id LIMIT 1');
    if (compound) {
      const badLead = await api.inject({
        method: 'POST',
        url: `/v1/compounds/${compound.id}/leads`,
        remoteAddress,
        headers: {'idempotency-key': randomUUID()},
        payload: {fullName: 'اختبار كمبوند', phone: '+447911123456', unitType: 'شقة', purpose: 'SALE'},
      });
      assert.equal(badLead.statusCode, 400);

      const okLead = await api.inject({
        method: 'POST',
        url: `/v1/compounds/${compound.id}/leads`,
        remoteAddress,
        headers: {'idempotency-key': randomUUID()},
        payload: {fullName: 'اختبار كمبوند', phone: '٠١١٩٨٧٦٥٤٣٢', unitType: 'شقة', purpose: 'SALE'},
      });
      assert.equal(okLead.statusCode, 201);
      compoundLeadId = okLead.json().id;
      const {rows: [storedLead]} = await pool.query('SELECT phone FROM compound_leads WHERE id = $1', [compoundLeadId]);
      assert.equal(storedLead.phone, '+201198765432');
    }
  } finally {
    await app.close();
    if (compoundLeadId) await pool.query('DELETE FROM compound_leads WHERE id = $1', [compoundLeadId]).catch(() => {});
    if (planRequestId) await pool.query('DELETE FROM plan_requests WHERE id = $1', [planRequestId]).catch(() => {});
    if (viewingId) {
      await pool.query('DELETE FROM lead_events WHERE property_id = $1', [propertyId]).catch(() => {});
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = $1', [viewingId]).catch(() => {});
      await pool.query('DELETE FROM viewing_requests WHERE id = $1', [viewingId]).catch(() => {});
    }
    if (propertyId) {
      await pool.query("UPDATE properties SET status = 'DRAFT', live_revision_id = NULL, expires_at = NULL WHERE id = $1", [propertyId]).catch(() => {});
      await pool.query('DELETE FROM property_revisions WHERE property_id = $1', [propertyId]).catch(() => {});
      await pool.query('DELETE FROM properties WHERE id = $1', [propertyId]).catch(() => {});
    }
    if (challengeIds.length) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [challengeIds]).catch(() => {});
    }
    if (userIds.length) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]).catch(() => {});
    }
    await pool.end();
  }
});
