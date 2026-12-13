import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import pg from 'pg';
import {createApp} from './src/app.mjs';
import {SearchService} from './src/modules/search/index.mjs';

const remoteIp = () => `fd30::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

test('Phase 2 + Phase 3 E2E: admin-approved real listing appears in Details, Search, and Map (approximate geo only), then disappears on withdrawal even if a stale published event replays', async () => {
  const indexName = `properties_p2p3_${Date.now()}`;
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  process.env.MEILISEARCH_INDEX = indexName;
  process.env.SEARCH_SOURCE_MODE = 'postgres';

  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  });
  const app = await createApp();
  await app.init();
  const api = app.getHttpAdapter().getInstance();
  const searchService = app.get(SearchService);
  searchService.meili.indexName = indexName;

  /** @type {string[]} */
  const createdEmails = [];
  /** @type {string | null} */
  let createdPropertyId = null;

  try {
    await searchService.meili.ensureIndex(indexName);

    // Resolve real Cairo -> New Cairo -> Fifth Settlement IDs from reference tables
    const {rows: [loc]} = await pool.query(`
      SELECT g.id AS "govId", c.id AS "cityId", d.id AS "districtId", d.slug AS "districtSlug"
      FROM districts d
      JOIN cities c ON c.id = d.city_id
      JOIN governorates g ON g.id = c.governorate_id
      WHERE d.slug = 'fifth-settlement'
      LIMIT 1
    `);
    assert(loc, 'Expected fifth-settlement district in seeded reference tables');

    /** @param {'LISTER' | 'ADMIN'} role */
    async function createUser(role) {
      const email = `p2p3-${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      createdEmails.push(email);
      const reg = await api.inject({
        method: 'POST',
        url: '/v1/auth/register',
        remoteAddress: remoteIp(),
        headers: {'idempotency-key': randomUUID()},
        payload: {email, password, fullName: `Phase2+3 ${role}`},
      });
      assert.equal(reg.statusCode, 201);
      const id = reg.json().id;
      await pool.query(
        "UPDATE users SET role = $2::user_role, phone_verified_at = CASE WHEN $2::user_role = 'LISTER' THEN now() END WHERE id = $1",
        [id, role],
      );
      const login = await api.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress: remoteIp(),
        payload: {email, password},
      });
      assert.equal(login.statusCode, 200);
      return {id, ...login.json()};
    }

    const lister = await createUser('LISTER');
    const admin = await createUser('ADMIN');
    const listerAuth = {authorization: `Bearer ${lister.accessToken}`};
    const adminAuth = {authorization: `Bearer ${admin.accessToken}`};

    // 1. Lister creates draft property via Phase 2 API
    const started = await api.inject({
      method: 'POST',
      url: '/v1/me/properties',
      remoteAddress: remoteIp(),
      headers: {...listerAuth, 'idempotency-key': randomUUID()},
      payload: {purpose: 'RENT', categoryId: 1},
    });
    assert.equal(started.statusCode, 201);
    const draft = started.json();
    createdPropertyId = draft.id;
    const ref = draft.ref;

    // 2. Attach a READY media asset for this draft revision and save full content
    const {rows: [mediaRow]} = await pool.query(`
      INSERT INTO media_assets (property_id, owner_id, uploaded_for, mime, bytes, sha256, status, blurhash)
      VALUES ($1, $2, $3, 'image/jpeg', 12000, $4, 'READY', 'LEHV6nWB2yk8pyo0adR*.7kCMdnj')
      RETURNING id
    `, [draft.id, lister.id, draft.editor.id, randomBytes(32).toString('hex')]);

    const exactPin = {lat: 30.019871, lng: 31.494314};
    const titleAr = 'شقة مفروشة حقيقية للتكامل في التجمع الخامس';
    const patched = await api.inject({
      method: 'PATCH',
      url: `/v1/me/properties/${draft.id}`,
      remoteAddress: remoteIp(),
      headers: listerAuth,
      payload: {
        version: draft.version,
        revisionId: draft.editor.id,
        photos: [mediaRow.id],
        content: {
          title: titleAr,
          titleEn: 'Real Integration Furnished Apartment in Fifth Settlement',
          description: 'شقة حقيقية معتمدة لاختبار التكامل بين المرحلتين الثانية والثالثة في التجمع الخامس.',
          location: {
            governorateId: loc.govId,
            cityId: loc.cityId,
            districtId: loc.districtId,
            precision: 'APPROXIMATE',
            pin: exactPin,
          },
          areaSqm: 175.5,
          attributes: {bedrooms: 3, floor: 4},
          amenities: [],
          priceEgp: '16500',
          rentPeriod: 'MONTHLY',
          payment: 'CASH',
        },
      },
    });
    assert.equal(patched.statusCode, 200);
    const saved = patched.json();

    // 3. Lister submits for review
    const submitted = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/actions`,
      remoteAddress: remoteIp(),
      headers: listerAuth,
      payload: {version: saved.version, action: 'SUBMIT'},
    });
    assert.equal(submitted.statusCode, 201);
    const pending = submitted.json();

    // 4. Before approval: MUST NOT appear in Details, Search, or Map
    const preDetail = await api.inject({method: 'GET', url: `/v1/public/properties/${ref}`, remoteAddress: remoteIp()});
    assert.equal(preDetail.statusCode, 404);
    await searchService.indexer.drainOutboxBatch(100);
    const preSearch = await api.inject({method: 'GET', url: `/v1/search/properties?q=${encodeURIComponent(ref)}`, remoteAddress: remoteIp()});
    assert.equal(preSearch.statusCode, 200);
    assert(!preSearch.json().items.some((/** @type {any} */ item) => item.refCode === ref));

    // 5. Admin locks and approves via Phase 2 moderation API
    const locked = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/revisions/${pending.editor.id}/lock`,
      remoteAddress: remoteIp(),
      headers: adminAuth,
      payload: {version: pending.version},
    });
    assert.equal(locked.statusCode, 201);

    const approved = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/review`,
      remoteAddress: remoteIp(),
      headers: adminAuth,
      payload: {version: pending.version, revisionId: pending.editor.id, decision: 'APPROVE'},
    });
    assert.equal(approved.statusCode, 201);
    const liveListing = approved.json();

    // 6. Phase 3 Search Indexer drains the real Phase 2 outbox event
    const drainedPublish = await searchService.indexer.drainOutboxBatch(200);
    assert(drainedPublish.processed >= 1, 'Expected Phase 3 indexer to process real property.published outbox event');
    const {rows: [receipt]} = await pool.query(`
      SELECT r.event_id FROM search_index_receipts r
      JOIN outbox_events o ON o.id = r.event_id
      WHERE o.aggregate_id = $1 AND o.event = 'property.published'
    `, [draft.id]);
    assert(receipt, 'Expected the publication receipt to persist in PostgreSQL');

    // 7. Verify the EXACT SAME listing appears in Details, Search, AND Map with approximate geo only
    const pubDetail = await api.inject({method: 'GET', url: `/v1/public/properties/${ref}`, remoteAddress: remoteIp()});
    assert.equal(pubDetail.statusCode, 200);
    const detailBody = pubDetail.json();
    assert.equal(detailBody.ref, ref);
    assert.equal(detailBody.title, titleAr);

    const searchRes = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent('شقة التجمع')}&district=${loc.districtSlug}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(searchRes.statusCode, 200);
    const searchHit = searchRes.json().items.find((/** @type {any} */ item) => item.refCode === ref);
    assert(searchHit, `Expected admin-approved listing ${ref} in Search results`);
    assert.equal(searchHit.areaSqm, 176);
    assert.equal(Object.hasOwn(searchHit,'areaSqmExact'),false);
    const detail = await api.inject({method:'GET',url:`/v1/search/properties/${ref}`,remoteAddress:remoteIp()});
    assert.equal(detail.statusCode,200);
    assert.equal(detail.headers['makani-area-sqm'],'175.5');
    assert.equal(detail.json().property.areaSqm,176);
    for (const hit of [detail.json().property,...detail.json().similar]) {
      assert.equal(Object.hasOwn(hit,'areaSqmExact'),false);
    }
    assert(searchHit.geo, 'Expected public approximate geo on search hit');
    assert.notDeepEqual(searchHit.geo, exactPin, 'Exact private pin MUST NEVER be exposed in Search');
    assert.deepEqual(searchHit.geo, detailBody.location.point, 'Search geo must match Phase 2 quantized public_location');

    const mapRes = await api.inject({
      method: 'GET',
      url: '/v1/search/map-clusters?bbox=31.3,29.9,31.6,30.15&zoom=15',
      remoteAddress: remoteIp(),
    });
    assert.equal(mapRes.statusCode, 200);
    const mapPin = mapRes.json().clusters.find((/** @type {any} */ c) => c.refCode === ref);
    assert(mapPin, `Expected admin-approved listing ${ref} on Map`);
    assert.notEqual(mapPin.lat, exactPin.lat);
    assert.notEqual(mapPin.lng, exactPin.lng);

    // 8. Pause indexer, withdraw listing via Phase 2 API, verify immediate 410 in Details
    searchService.indexer.pause();
    const withdrawn = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/actions`,
      remoteAddress: remoteIp(),
      headers: listerAuth,
      payload: {version: liveListing.version, action: 'WITHDRAW'},
    });
    assert.equal(withdrawn.statusCode, 201);

    const detailAfterWithdraw = await api.inject({
      method: 'GET',
      url: `/v1/public/properties/${ref}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(detailAfterWithdraw.statusCode, 410, 'Withdrawn listing must return 410 immediately even while indexer is paused');

    // 9. Resume indexer, drain real property.hidden event, and replay stale property.published event
    const withdrawDrainStart = Date.now();
    searchService.indexer.resume();
    await searchService.indexer.drainOutboxBatch(200);
    assert(Date.now() - withdrawDrainStart < 5000, 'Withdrawal removal exceeded 5s SLO');

    // Replay stale publish event with older version: MUST NOT re-index withdrawn listing
    await searchService.indexer.syncPropertyFromTruth(draft.id, liveListing.version);

    const searchAfterWithdraw = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent(ref)}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(searchAfterWithdraw.statusCode, 200);
    assert(!searchAfterWithdraw.json().items.some((/** @type {any} */ item) => item.refCode === ref),
      'Withdrawn listing MUST NOT appear in Search');

    const mapAfterWithdraw = await api.inject({
      method: 'GET',
      url: '/v1/search/map-clusters?bbox=31.3,29.9,31.6,30.15&zoom=15',
      remoteAddress: remoteIp(),
    });
    assert.equal(mapAfterWithdraw.statusCode, 200);
    assert(!mapAfterWithdraw.json().clusters.some((/** @type {any} */ c) => c.refCode === ref),
      'Withdrawn listing MUST NOT appear on Map');
  } finally {
    await searchService.meili.deleteIndex(indexName).catch(() => {});
    await app.close();
    if (createdPropertyId) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM property_publication WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM properties WHERE id = $1', [createdPropertyId]).catch(() => {});
    }
    if (createdEmails.length) {
      await pool.query('DELETE FROM users WHERE email = ANY($1::citext[])', [createdEmails]).catch(() => {});
    }
    await pool.end();
  }
});
