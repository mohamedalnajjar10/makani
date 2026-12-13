import assert from 'node:assert/strict';
import {createHash, createHmac, randomBytes, randomInt, randomUUID} from 'node:crypto';
import {Writable} from 'node:stream';
import {after, test} from 'node:test';
import {SignJWT} from 'jose';
import pg from 'pg';
import sharp from 'sharp';
import {createApp, scrubSensitiveText} from './src/app.mjs';
import {consumePublication} from './src/modules/engagement/index.mjs';
import {resolveClientIp} from './src/modules/identity/index.mjs';
import {createDevBuckets, propertyPool, relayPropertyEvent} from './src/modules/properties/index.mjs';
import {SearchService} from './src/modules/search/index.mjs';

const randomIp = () => `fd55::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

/** @param {string} base32 */
function totpCode(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bitString = [...base32].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const secret = Buffer.from((bitString.match(/.{8}/g) ?? []).map(bits => parseInt(bits, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', secret).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

after(async () => {
  await propertyPool.end().catch(() => {});
});

test('Phase 5 hardening: IDOR isolation, role boundaries, media EXIF/revocation privacy, search outage consistency, JWT/proxy/payload guards', async () => {
  const signingHex = randomBytes(32).toString('hex');
  const indexName = `properties_p5_sec_${Date.now()}`;
  process.env.AUTH_SIGNING_KEY = signingHex;
  process.env.MEILISEARCH_INDEX = indexName;
  process.env.SEARCH_SOURCE_MODE = 'postgres';
  process.env.TRUSTED_PROXY_IPS = '127.0.0.1';

  await createDevBuckets();

  const logChunks = /** @type {string[]} */ ([]);
  const loggerStream = new Writable({
    write(chunk, _enc, cb) {
      logChunks.push(chunk.toString('utf8'));
      cb();
    },
  });

  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  });
  const app = await createApp({loggerStream});
  await app.init();
  const api = app.getHttpAdapter().getInstance();
  const searchService = app.get(SearchService);
  searchService.meili.indexName = indexName;

  const createdUserIds = /** @type {string[]} */ ([]);
  let createdPropertyId = /** @type {string | null} */ (null);

  try {
    await searchService.meili.ensureIndex(indexName);

    /** @param {{role?: 'SEEKER'|'LISTER'|'MODERATOR'|'ADMIN', verifiedPhone?: boolean, status?: 'ACTIVE'|'SUSPENDED'|'BANNED'}} [opts] */
    async function makeAccount(opts = {}) {
      const email = `p5-sec-${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      const reg = await api.inject({
        method: 'POST',
        url: '/v1/auth/register',
        remoteAddress: randomIp(),
        headers: {'idempotency-key': randomUUID()},
        payload: {email, password, fullName: `P5 ${opts.role || 'SEEKER'}`},
      });
      assert.equal(reg.statusCode, 201);
      const id = reg.json().id;
      createdUserIds.push(id);

      if (opts.verifiedPhone) {
        const phone = `+2010${randomInt(100000000).toString().padStart(8, '0')}`;
        await pool.query('UPDATE users SET phone_e164 = $1, phone_verified_at = now() WHERE id = $2', [phone, id]);
      }
      if (opts.role && opts.role !== 'SEEKER') {
        await pool.query('UPDATE users SET role = $1::user_role WHERE id = $2', [opts.role, id]);
      }
      const login = await api.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress: randomIp(),
        payload: {email, password},
      });
      assert.equal(login.statusCode, 200);
      const session = login.json();

      if (opts.status && opts.status !== 'ACTIVE') {
        await pool.query('UPDATE users SET status = $1::user_status WHERE id = $2', [opts.status, id]);
      }
      return {id, email, password, ...session};
    }

    const seeker = await makeAccount({role: 'SEEKER'});
    const compromisedSeeker = await makeAccount({role: 'SEEKER'});
    const unverifiedLister = await makeAccount({role: 'LISTER', verifiedPhone: false});
    const listerA = await makeAccount({role: 'LISTER', verifiedPhone: true});
    const listerB = await makeAccount({role: 'LISTER', verifiedPhone: true});
    const modA = await makeAccount({role: 'MODERATOR'});
    const modB = await makeAccount({role: 'MODERATOR'});
    const admin = await makeAccount({role: 'ADMIN'});
    const suspended = await makeAccount({role: 'LISTER', verifiedPhone: true, status: 'SUSPENDED'});
    const banned = await makeAccount({role: 'LISTER', verifiedPhone: true, status: 'BANNED'});

    // 1. Proxy / IP spoofing defense: untrusted peer CANNOT spoof CF-Connecting-IP or X-Forwarded-For
    const spoofed = resolveClientIp(
      {ip: '198.51.100.22', headers: {'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '203.0.113.8'}},
      '127.0.0.1',
    );
    assert.equal(spoofed, '198.51.100.22', 'Untrusted peer must not spoof client IP');
    const trustedResolved = resolveClientIp(
      {ip: '127.0.0.1', headers: {'cf-connecting-ip': '203.0.113.9'}},
      '127.0.0.1',
    );
    assert.equal(trustedResolved, '203.0.113.9', 'Trusted proxy should honor CF-Connecting-IP');

    // 2. JWT integrity & suspended/banned rejection
    const wrongKeyJwt = await new SignJWT({sub: admin.id, role: 'ADMIN', tv: 0, pv: true, sid: randomUUID()})
      .setProtectedHeader({alg: 'HS256', typ: 'JWT'})
      .setIssuer('makani')
      .setAudience('makani-api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(randomBytes(32));
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${wrongKeyJwt}`}})).statusCode, 401);

    const algNoneToken = `${Buffer.from(JSON.stringify({alg: 'none', typ: 'JWT'})).toString('base64url')}.${Buffer.from(JSON.stringify({sub: admin.id, role: 'ADMIN', tv: 0, pv: true, sid: randomUUID(), iss: 'makani', aud: 'makani-api', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600})).toString('base64url')}.`;
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${algNoneToken}`}})).statusCode, 401);

    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${suspended.accessToken}`}})).statusCode, 401);
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${banned.accessToken}`}})).statusCode, 401);

    // 3. Refresh token reuse revokes entire family immediately
    const rotated = await api.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      remoteAddress: randomIp(),
      payload: {refreshToken: compromisedSeeker.refreshToken},
    });
    assert.equal(rotated.statusCode, 200);
    const newRefresh = rotated.json().refreshToken;
    const reuseAttempt = await api.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      remoteAddress: randomIp(),
      payload: {refreshToken: compromisedSeeker.refreshToken},
    });
    assert.equal(reuseAttempt.statusCode, 401);
    const postCompromise = await api.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      remoteAddress: randomIp(),
      payload: {refreshToken: newRefresh},
    });
    assert.equal(postCompromise.statusCode, 401, 'Reused refresh token must revoke active sibling in family');
    const postCompromiseAccess = await api.inject({
      method: 'GET',
      url: '/v1/me',
      headers: {authorization: `Bearer ${compromisedSeeker.accessToken}`},
    });
    assert.equal(postCompromiseAccess.statusCode, 401, 'Access token of compromised family must fail immediately');

    // 4. Cross-account session isolation (foreign session delete returns 404, not 403)
    const listerASessions = await api.inject({
      method: 'GET',
      url: '/v1/me/sessions',
      headers: {authorization: `Bearer ${listerA.accessToken}`},
    });
    assert.equal(listerASessions.statusCode, 200);
    const familyIdA = listerASessions.json().items[0].id;
    const foreignDeleteSession = await api.inject({
      method: 'DELETE',
      url: `/v1/me/sessions/${familyIdA}`,
      headers: {authorization: `Bearer ${listerB.accessToken}`},
    });
    assert.equal(foreignDeleteSession.statusCode, 404);

    // 5. Role boundaries for creating listings
    for (const denied of [seeker, unverifiedLister]) {
      const res = await api.inject({
        method: 'POST',
        url: '/v1/me/properties',
        headers: {authorization: `Bearer ${denied.accessToken}`},
        payload: {purpose: 'RENT', categoryId: 1},
      });
      assert.equal(res.statusCode, 403);
    }

    // 6. Lister A creates draft + uploads real JPEG with sensitive EXIF/GPS metadata
    const draftRes = await api.inject({
      method: 'POST',
      url: '/v1/me/properties',
      headers: {authorization: `Bearer ${listerA.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {purpose: 'RENT', categoryId: 1},
    });
    assert.equal(draftRes.statusCode, 201);
    const draft = draftRes.json();
    createdPropertyId = draft.id;
    const revisionId = draft.editor.id;

    // Cross-account IDOR checks on draft (must return 404, never 403 or 200)
    assert.equal((await api.inject({method: 'GET', url: `/v1/me/properties/${draft.id}`, headers: {authorization: `Bearer ${listerB.accessToken}`}})).statusCode, 404);
    assert.equal((await api.inject({method: 'PATCH', url: `/v1/me/properties/${draft.id}`, headers: {authorization: `Bearer ${listerB.accessToken}`}, payload: {version: 1, revisionId, photos: [], content: {}}})).statusCode, 404);
    assert.equal((await api.inject({method: 'POST', url: `/v1/me/properties/${draft.id}/actions`, headers: {authorization: `Bearer ${listerB.accessToken}`}, payload: {version: 1, action: 'SUBMIT'}})).statusCode, 404);

    // Upload JPEG carrying EXIF Artist + Copyright markers
    const jpegWithExif = await sharp({create: {width: 1200, height: 800, channels: 3, background: '#3a7d72'}})
      .withExif({IFD0: {Artist: 'SENSITIVE_OWNER_NAME', Copyright: 'PRIVATE_GPS_TAG_30.0198_31.4943'}})
      .jpeg()
      .toBuffer();
    const sha = createHash('sha256').update(jpegWithExif).digest('hex');

    const intentRes = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/photos`,
      headers: {authorization: `Bearer ${listerA.accessToken}`},
      payload: {revisionId, mime: 'image/jpeg', bytes: jpegWithExif.length, sha256: sha},
    });
    assert.equal(intentRes.statusCode, 201);
    const intent = intentRes.json();

    const putRes = await fetch(intent.presignedPutUrl, {
      method: 'PUT',
      headers: intent.requiredHeaders,
      body: new Uint8Array(jpegWithExif),
    });
    assert.equal(putRes.status, 200);

    // Lister B cannot complete Lister A's upload (404)
    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/photos/${intent.mediaId}/complete`,
      headers: {authorization: `Bearer ${listerB.accessToken}`},
    })).statusCode, 404);

    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/photos/${intent.mediaId}/complete`,
      headers: {authorization: `Bearer ${listerA.accessToken}`},
    })).statusCode, 201);

    // Process media via real worker relay
    while (await relayPropertyEvent()) { /* drain */ }

    // Draft photo must NOT be publicly accessible or previewable by Lister B or Moderator before submission
    assert.equal((await api.inject({method: 'GET', url: `/v1/public/property-media/${intent.mediaId}/md`})).statusCode, 404);
    assert.equal((await api.inject({method: 'GET', url: `/v1/media/${intent.mediaId}/private-url`, headers: {authorization: `Bearer ${listerB.accessToken}`}})).statusCode, 404);
    assert.equal((await api.inject({method: 'GET', url: `/v1/media/${intent.mediaId}/private-url`, headers: {authorization: `Bearer ${modA.accessToken}`}})).statusCode, 404);

    // 7. Save draft with exactPin and submit for review
    const {rows: [loc]} = await pool.query(`
      SELECT g.id AS "govId", c.id AS "cityId", d.id AS "districtId"
      FROM districts d JOIN cities c ON c.id = d.city_id JOIN governorates g ON g.id = c.governorate_id
      WHERE d.slug = 'fifth-settlement' LIMIT 1
    `);
    assert(loc);

    const exactPin = {lat: 30.019871, lng: 31.494314};
    const patchRes = await api.inject({
      method: 'PATCH',
      url: `/v1/me/properties/${draft.id}`,
      headers: {authorization: `Bearer ${listerA.accessToken}`},
      payload: {
        version: draft.version,
        revisionId,
        photos: [intent.mediaId],
        content: {
          title: 'شقة فحص أمان المرحلة الخامسة في التجمع الخامس',
          titleEn: 'Phase 5 Hardening Security Apartment Fifth Settlement',
          description: 'اختبار دفاعي لخصوصية الصور والموقع الدقيق واتساق محرك البحث في المرحلة الخامسة.',
          location: {
            governorateId: loc.govId,
            cityId: loc.cityId,
            districtId: loc.districtId,
            precision: 'APPROXIMATE',
            pin: exactPin,
          },
          areaSqm: 160,
          attributes: {bedrooms: 3, floor: 3},
          amenities: [],
          priceEgp: '17000',
          rentPeriod: 'MONTHLY',
          payment: 'CASH',
        },
      },
    });
    assert.equal(patchRes.statusCode, 200);
    const saved = patchRes.json();

    const submitRes = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/actions`,
      headers: {authorization: `Bearer ${listerA.accessToken}`},
      payload: {version: saved.version, action: 'SUBMIT'},
    });
    assert.equal(submitRes.statusCode, 201);
    const submitted = submitRes.json();

    // 8. Moderator lock isolation: Mod A locks, Mod B cannot steal lock or decide
    const lockA = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/revisions/${revisionId}/lock`,
      headers: {authorization: `Bearer ${modA.accessToken}`},
      payload: {version: submitted.version},
    });
    assert.equal(lockA.statusCode, 201);

    const lockB = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/revisions/${revisionId}/lock`,
      headers: {authorization: `Bearer ${modB.accessToken}`},
      payload: {version: submitted.version},
    });
    assert.equal(lockB.statusCode, 409);

    const decideB = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/review`,
      headers: {authorization: `Bearer ${modB.accessToken}`},
      payload: {version: submitted.version, revisionId, decision: 'APPROVE'},
    });
    assert.equal(decideB.statusCode, 409);

    // Mod A approves
    const approvedRes = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/review`,
      headers: {authorization: `Bearer ${modA.accessToken}`},
      payload: {version: submitted.version, revisionId, decision: 'APPROVE'},
    });
    assert.equal(approvedRes.statusCode, 201);
    const approved = approvedRes.json();

    // 9. Verify EXIF stripped from published public photo variant
    const publicImgRes = await api.inject({
      method: 'GET',
      url: `/v1/public/property-media/${intent.mediaId}/lg`,
    });
    assert.equal(publicImgRes.statusCode, 200);
    assert.equal(publicImgRes.headers['content-type'], 'image/webp');
    const imgBuf = publicImgRes.rawPayload;
    assert(!imgBuf.includes(Buffer.from('SENSITIVE_OWNER_NAME')), 'EXIF artist leaked into public variant');
    assert(!imgBuf.includes(Buffer.from('PRIVATE_GPS_TAG')), 'EXIF GPS marker leaked into public variant');
    const outMeta = await sharp(imgBuf).metadata();
    assert.equal(outMeta.format, 'webp');
    assert.equal(outMeta.exif, undefined, 'Public WebP must not carry EXIF block');

    // 10. Index into Meilisearch and verify exactPin is NEVER exposed in Details, Search, or Map
    const idxStart = performance.now();
    await searchService.indexer.drainOutboxBatch(200);
    const idxMs = performance.now() - idxStart;
    assert(idxMs < 10000, `Search indexing exceeded 10s NFR-07 SLA (${idxMs}ms)`);

    const publicDetail = await api.inject({method: 'GET', url: `/v1/public/properties/${draft.ref}`});
    assert.equal(publicDetail.statusCode, 200);
    assert(!JSON.stringify(publicDetail.json()).includes('30.019871'), 'Exact latitude leaked in public detail');
    assert(!JSON.stringify(publicDetail.json()).includes('31.494314'), 'Exact longitude leaked in public detail');

    const searchRes = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent(draft.ref)}`,
      remoteAddress: randomIp(),
    });
    assert.equal(searchRes.statusCode, 200);
    const hit = searchRes.json().items.find((/** @type {{id: string}} */ i) => i.id === draft.id);
    assert(hit, 'Approved listing must appear in search');
    assert.notEqual(hit.geo?.lat, exactPin.lat, 'Search geo must be approximate, never exactPin');

    // 11. Immediate photo revocation privacy check (§13.3)
    const revokeRes = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${draft.id}/photos/revoke`,
      headers: {authorization: `Bearer ${admin.accessToken}`},
      payload: {version: approved.version, mediaId: intent.mediaId, reason: 'Phase 5 privacy drill revocation'},
    });
    assert.equal(revokeRes.statusCode, 201);
    const revokedVersion = revokeRes.json().version;

    assert.equal((await api.inject({method: 'GET', url: `/v1/public/property-media/${intent.mediaId}/lg`})).statusCode, 404);
    assert.equal((await api.inject({method: 'GET', url: `/v1/media/${intent.mediaId}/private-url`, headers: {authorization: `Bearer ${listerA.accessToken}`}})).statusCode, 404);

    // 12. Search consistency while indexer is paused + stale event replay protection (§12.7)
    searchService.indexer.pause();
    const withdrawRes = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${draft.id}/actions`,
      headers: {authorization: `Bearer ${listerA.accessToken}`},
      payload: {version: revokedVersion, action: 'WITHDRAW'},
    });
    assert.equal(withdrawRes.statusCode, 201);

    // Before indexer runs, live detail endpoint MUST already reject with 410 Gone
    assert.equal((await api.inject({method: 'GET', url: `/v1/public/properties/${draft.ref}`})).statusCode, 410);
    assert.equal((await api.inject({method: 'GET', url: `/v1/search/properties/${draft.ref}`})).statusCode, 410);

    // Resume indexer + replay stale property.published version -> must stay absent
    searchService.indexer.resume();
    await searchService.indexer.drainOutboxBatch(200);
    await searchService.indexer.syncPropertyFromTruth(draft.id, approved.version);
    const afterSearch = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent(draft.ref)}`,
      remoteAddress: randomIp(),
    });
    assert.equal(afterSearch.statusCode, 200);
    assert.equal(afterSearch.json().items.some((/** @type {{id: string}} */ i) => i.id === draft.id), false);

    // 13. Body limit (> 1 MiB rejected with 413)
    const oversizedPayload = JSON.stringify({email: 'big@example.test', password: 'A'.repeat(1_200_000)});
    const bigRes = await api.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: randomIp(),
      headers: {'content-type': 'application/json'},
      payload: oversizedPayload,
    });
    assert.equal(bigRes.statusCode, 413, 'Payloads > 1 MiB must be rejected with 413');

    // 14. Log scrubbing verification (§19.1)
    const rawLine = 'GET /v1/webhooks/whatsapp?hub.verify_token=secret123 phone=+201012345678 Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig';
    const scrubbed = scrubSensitiveText(rawLine);
    assert(!scrubbed.includes('secret123'));
    assert(!scrubbed.includes('+201012345678'));
    assert(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));

    const allLogs = logChunks.join('');
    assert(!allLogs.includes(listerA.password));
    assert(!allLogs.includes(listerA.accessToken));
    assert(!allLogs.includes(listerA.refreshToken));
  } finally {
    await searchService.meili.deleteIndex(indexName).catch(() => {});
    if (createdPropertyId) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM property_publication WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM moderation_decisions WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM moderation_locks WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id = $1)', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM property_status_history WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM revision_media WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id = $1)', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM media_assets WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('UPDATE properties SET live_revision_id = NULL, editor_id = NULL WHERE id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM property_revisions WHERE property_id = $1', [createdPropertyId]).catch(() => {});
      await pool.query('DELETE FROM properties WHERE id = $1', [createdPropertyId]).catch(() => {});
    }
    if (createdUserIds.length) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
    }
    await app.close();
    await pool.end();
  }
});

test('Phase 4 + Phase 5 unified hardening: readiness, security headers, key rotation, Phase 4 authz/isolation (admin 2FA, contact reveal, viewings, alerts, plans, reports), 10/day create limit, and mandatory §19.3 DELETE /v1/me 4-flow acceptance', async () => {
  const key1 = randomBytes(32).toString('hex');
  const key2 = randomBytes(32).toString('hex');
  const indexName = `properties_p5_unified_${Date.now()}`;
  const prevAllowedWeb = process.env.MAKANI_WEB_ORIGIN;
  const prevTotpReq = process.env.ADMIN_TOTP_REQUIRED;
  const prevTotpKey = process.env.ADMIN_TOTP_KEY;

  process.env.AUTH_SIGNING_KEY = key1;
  delete process.env.AUTH_SIGNING_KEY_PREVIOUS;
  process.env.MAKANI_WEB_ORIGIN = 'https://makani.eg';
  process.env.ADMIN_TOTP_REQUIRED = '1';
  process.env.ADMIN_TOTP_KEY = randomBytes(32).toString('hex');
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

  const createdUserIds = /** @type {string[]} */ ([]);
  const createdPropertyIds = /** @type {string[]} */ ([]);
  let createdPlanCode = /** @type {string | null} */ (null);

  try {
    await searchService.meili.ensureIndex(indexName);

    // 1. Readiness probe, Helmet security headers, CORS allowlist, and Reference Cache-Control
    const readyRes = await api.inject({method: 'GET', url: '/health/ready'});
    assert.equal(readyRes.statusCode, 200);
    assert.equal(readyRes.json().status, 'ok');
    assert.equal(readyRes.headers['x-content-type-options'], 'nosniff');
    assert.equal(readyRes.headers['x-frame-options'], 'DENY');
    assert.equal(readyRes.headers['cross-origin-resource-policy'], 'same-site');

    const catRes = await api.inject({
      method: 'GET',
      url: '/v1/categories',
      headers: {origin: 'https://makani.eg'},
    });
    assert.equal(catRes.statusCode, 200);
    assert.match(String(catRes.headers['cache-control']), /s-maxage=3600/);
    assert.equal(catRes.headers['access-control-allow-origin'], 'https://makani.eg');

    const deniedCors = await api.inject({
      method: 'GET',
      url: '/v1/categories',
      headers: {origin: 'https://evil.example.test'},
    });
    assert.equal(deniedCors.headers['access-control-allow-origin'], undefined);

    /** @param {{role?: 'SEEKER'|'LISTER'|'MODERATOR'|'ADMIN', verifiedPhone?: boolean}} [opts] */
    async function makeAccount(opts = {}) {
      const email = `p5-u-${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      const reg = await api.inject({
        method: 'POST',
        url: '/v1/auth/register',
        remoteAddress: randomIp(),
        headers: {'idempotency-key': randomUUID()},
        payload: {email, password, fullName: `Unified ${opts.role || 'SEEKER'}`},
      });
      assert.equal(reg.statusCode, 201);
      const id = reg.json().id;
      createdUserIds.push(id);
      const phone = `+2012${randomInt(100000000).toString().padStart(8, '0')}`;
      if (opts.verifiedPhone) {
        await pool.query('UPDATE users SET phone_e164 = $1, phone_verified_at = now() WHERE id = $2', [phone, id]);
      }
      if (opts.role && opts.role !== 'SEEKER') {
        await pool.query('UPDATE users SET role = $1::user_role WHERE id = $2', [opts.role, id]);
      }
      const login = await api.inject({
        method: 'POST',
        url: '/v1/auth/login',
        remoteAddress: randomIp(),
        payload: {email, password},
      });
      assert.equal(login.statusCode, 200);
      return {id, email, password, phone, ...login.json()};
    }

    const seekerA = await makeAccount({role: 'SEEKER'});
    const seekerB = await makeAccount({role: 'SEEKER'});
    const listerDel = await makeAccount({role: 'LISTER', verifiedPhone: true});
    const listerQuota = await makeAccount({role: 'LISTER', verifiedPhone: true});
    const moderator = await makeAccount({role: 'MODERATOR'});
    const admin = await makeAccount({role: 'ADMIN'});

    // 2. Zero-downtime JWT key rotation via AUTH_SIGNING_KEY_PREVIOUS
    process.env.AUTH_SIGNING_KEY = key2;
    process.env.AUTH_SIGNING_KEY_PREVIOUS = key1;
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${seekerA.accessToken}`}})).statusCode, 200);
    const rotatedSeekerA = await api.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      remoteAddress: randomIp(),
      payload: {refreshToken: seekerA.refreshToken},
    });
    assert.equal(rotatedSeekerA.statusCode, 200);
    const key2Access = rotatedSeekerA.json().accessToken;
    delete process.env.AUTH_SIGNING_KEY_PREVIOUS;
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${seekerA.accessToken}`}})).statusCode, 401);
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${key2Access}`}})).statusCode, 200);
    seekerA.accessToken = key2Access;
    seekerA.refreshToken = rotatedSeekerA.json().refreshToken;

    // Re-issue tokens under key2 for remaining actors
    for (const actor of [seekerB, listerDel, listerQuota, moderator, admin]) {
      const refRes = await api.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        remoteAddress: randomIp(),
        payload: {refreshToken: actor.refreshToken},
      });
      assert.equal(refRes.statusCode, 200);
      actor.accessToken = refRes.json().accessToken;
      actor.refreshToken = refRes.json().refreshToken;
    }

    // 3. Admin 2FA step-up & Role Separation across Phase 4 staff surfaces
    const adminOnlyRoutes = [
      '/v1/admin/users',
      '/v1/admin/plans',
      '/v1/admin/plan-requests',
      '/v1/admin/audit-logs',
      '/v1/admin/analytics/overview',
      '/v1/admin/tools/queues',
    ];
    for (const url of adminOnlyRoutes) {
      assert.equal((await api.inject({method: 'GET', url, headers: {authorization: `Bearer ${admin.accessToken}`}})).statusCode, 401, `Unverified admin must be blocked on ${url}`);
      assert.equal((await api.inject({method: 'GET', url, headers: {authorization: `Bearer ${seekerA.accessToken}`}})).statusCode, 403, `Seeker must get 403 on ${url}`);
      assert.equal((await api.inject({method: 'GET', url, headers: {authorization: `Bearer ${listerDel.accessToken}`}})).statusCode, 403, `Lister must get 403 on ${url}`);
    }

    // Enroll + verify Admin and Moderator TOTP
    const adminEnroll = await api.inject({method: 'POST', url: '/v1/admin/2fa/enroll', headers: {authorization: `Bearer ${admin.accessToken}`}});
    assert.equal(adminEnroll.statusCode, 201);
    assert.equal((await api.inject({
      method: 'POST',
      url: '/v1/admin/2fa/challenge',
      headers: {authorization: `Bearer ${admin.accessToken}`},
      payload: {code: totpCode(adminEnroll.json().secret)},
    })).statusCode, 201);

    const modEnroll = await api.inject({method: 'POST', url: '/v1/admin/2fa/enroll', headers: {authorization: `Bearer ${moderator.accessToken}`}});
    assert.equal(modEnroll.statusCode, 201);
    assert.equal((await api.inject({
      method: 'POST',
      url: '/v1/admin/2fa/challenge',
      headers: {authorization: `Bearer ${moderator.accessToken}`},
      payload: {code: totpCode(modEnroll.json().secret)},
    })).statusCode, 201);

    for (const url of adminOnlyRoutes) {
      assert.equal((await api.inject({method: 'GET', url, headers: {authorization: `Bearer ${admin.accessToken}`}})).statusCode, 200, `Verified admin must succeed on ${url}`);
      assert.equal((await api.inject({method: 'GET', url, headers: {authorization: `Bearer ${moderator.accessToken}`}})).statusCode, 403, `Moderator must get 403 on admin-only ${url}`);
    }
    assert.equal((await api.inject({method: 'GET', url: '/v1/admin/reports', headers: {authorization: `Bearer ${moderator.accessToken}`}})).statusCode, 200);
    assert.equal((await api.inject({method: 'GET', url: '/v1/admin/reports', headers: {authorization: `Bearer ${seekerA.accessToken}`}})).statusCode, 403);

    // 4. Create & approve a real listing owned by listerDel, then exercise Contact Reveal, Viewings, Saved Searches, Packages, Reports
    const {rows: [loc]} = await pool.query(`
      SELECT g.id AS "govId", c.id AS "cityId", d.id AS "districtId"
      FROM districts d JOIN cities c ON c.id = d.city_id JOIN governorates g ON g.id = c.governorate_id
      WHERE d.slug = 'fifth-settlement' LIMIT 1
    `);
    assert(loc);

    const createRes = await api.inject({
      method: 'POST',
      url: '/v1/me/properties',
      headers: {authorization: `Bearer ${listerDel.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {purpose: 'SALE', categoryId: 1},
    });
    assert.equal(createRes.statusCode, 201);
    const listing = createRes.json();
    createdPropertyIds.push(listing.id);

    const {rows: [mediaRow]} = await pool.query(`
      INSERT INTO media_assets (property_id, owner_id, uploaded_for, mime, bytes, sha256, status, blurhash)
      VALUES ($1, $2, $3, 'image/jpeg', 12000, $4, 'READY', 'LEHV6nWB2yk8pyo0adR*.7kCMdnj')
      RETURNING id
    `, [listing.id, listerDel.id, listing.editor.id, randomBytes(32).toString('hex')]);

    const uniqueMarker = `p5del${randomBytes(4).toString('hex')}`;
    const patchRes = await api.inject({
      method: 'PATCH',
      url: `/v1/me/properties/${listing.id}`,
      headers: {authorization: `Bearer ${listerDel.accessToken}`},
      payload: {
        version: listing.version,
        revisionId: listing.editor.id,
        photos: [mediaRow.id],
        content: {
          title: `شقة فحص م4 وم5 ${uniqueMarker}`,
          titleEn: `Unified Phase 4+5 Apartment ${uniqueMarker}`,
          description: 'اختبار تكاملي شامل لميزات المرحلة الرابعة وحذف الحساب في المرحلة الخامسة.',
          location: {
            governorateId: loc.govId,
            cityId: loc.cityId,
            districtId: loc.districtId,
            precision: 'APPROXIMATE',
            pin: {lat: 30.014512, lng: 31.498123},
          },
          areaSqm: 155,
          attributes: {bedrooms: 3, floor: 2},
          amenities: [],
          priceEgp: '3200000',
          rentPeriod: null,
          payment: 'CASH',
        },
      },
    });
    assert.equal(patchRes.statusCode, 200);
    const submitRes = await api.inject({
      method: 'POST',
      url: `/v1/me/properties/${listing.id}/actions`,
      headers: {authorization: `Bearer ${listerDel.accessToken}`},
      payload: {version: patchRes.json().version, action: 'SUBMIT'},
    });
    assert.equal(submitRes.statusCode, 201);
    const submitted = submitRes.json();

    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${listing.id}/revisions/${listing.editor.id}/lock`,
      headers: {authorization: `Bearer ${admin.accessToken}`},
      payload: {version: submitted.version},
    })).statusCode, 201);
    const approveRes = await api.inject({
      method: 'POST',
      url: `/v1/admin/properties/${listing.id}/review`,
      headers: {authorization: `Bearer ${admin.accessToken}`},
      payload: {version: submitted.version, revisionId: listing.editor.id, decision: 'APPROVE'},
    });
    assert.equal(approveRes.statusCode, 201);
    await searchService.indexer.drainOutboxBatch(200);

    // Contact reveal: guest 401, seekerA 200, idempotency conflict 409
    const revealKey = randomUUID();
    assert.equal((await api.inject({method: 'POST', url: `/v1/properties/${listing.id}/contact-reveal`, payload: {channel: 'PHONE'}})).statusCode, 401);
    const revealRes = await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/contact-reveal`,
      remoteAddress: randomIp(),
      headers: {authorization: `Bearer ${seekerA.accessToken}`, 'idempotency-key': revealKey},
      payload: {channel: 'PHONE'},
    });
    assert.equal(revealRes.statusCode, 200);
    assert.equal(revealRes.json().phone, listerDel.phone);
    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/contact-reveal`,
      remoteAddress: randomIp(),
      headers: {authorization: `Bearer ${seekerA.accessToken}`, 'idempotency-key': revealKey},
      payload: {channel: 'WHATSAPP'},
    })).statusCode, 409);

    // Viewing request: seekerA requests -> seekerB cannot inspect/cancel (404)
    const slotTime = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const viewRes = await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/viewing-requests`,
      headers: {authorization: `Bearer ${seekerA.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {slots: [slotTime], contactPhone: '+201012345678', message: 'Phase 5 viewing isolation check'},
    });
    assert.equal(viewRes.statusCode, 201);
    const viewingId = viewRes.json().id;
    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/viewing-requests/${viewingId}/cancel`,
      headers: {authorization: `Bearer ${seekerB.accessToken}`},
      payload: {reason: 'Unauthorized third party cancel', version: 1},
    })).statusCode, 404);

    // Saved search & Favorite for listerDel + cross-account isolation (404)
    assert.equal((await api.inject({
      method: 'PUT',
      url: `/v1/me/favorites/${listing.id}`,
      headers: {authorization: `Bearer ${listerDel.accessToken}`},
    })).statusCode, 200);
    const ssRes = await api.inject({
      method: 'POST',
      url: '/v1/me/saved-searches',
      headers: {authorization: `Bearer ${listerDel.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {name: 'Deleted user search', filters: {purpose: 'SALE', q: uniqueMarker}, locale: 'en', frequency: 'INSTANT', notifyPriceDrops: true, active: true},
    });
    assert.equal(ssRes.statusCode, 201);
    const savedSearchId = ssRes.json().id;
    assert.equal((await api.inject({
      method: 'DELETE',
      url: `/v1/me/saved-searches/${savedSearchId}`,
      headers: {authorization: `Bearer ${seekerB.accessToken}`},
    })).statusCode, 404);

    // Package plan request + report + moderator cannot BAN (403)
    createdPlanCode = `P5_${randomBytes(3).toString('hex').toUpperCase()}`;
    const planPut = await api.inject({
      method: 'PUT',
      url: `/v1/admin/plans/${createdPlanCode}`,
      headers: {authorization: `Bearer ${admin.accessToken}`},
      payload: {
        nameAr: 'باقة فحص م5',
        nameEn: 'Phase 5 Test Plan',
        displayPriceEgp: '500',
        durationDays: 30,
        listingSlots: 5,
        featureDays: 5,
        refreshCredits: 5,
        includesVerifiedBadge: false,
        active: true,
      },
    });
    assert.equal(planPut.statusCode, 200);
    const planId = planPut.json().id;

    const subscription = await api.inject({
      method: 'POST',
      url: '/v1/plan-requests',
      headers: {authorization: `Bearer ${listerDel.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {planId, phone: listerDel.phone},
    });
    assert.equal(subscription.statusCode, 201);
    const assignment = await api.inject({
      method: 'POST',
      url: `/v1/admin/users/${listerDel.id}/plan-assignments`,
      headers: {authorization: `Bearer ${admin.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {requestId: subscription.json().id},
    });
    assert.equal(assignment.statusCode, 201);
    const planReqRes = await api.inject({
      method: 'POST',
      url: '/v1/plan-requests',
      headers: {authorization: `Bearer ${listerDel.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {planId, phone: listerDel.phone, agency: 'Test Agency', note: 'Phase 5 test'},
    });
    assert.equal(planReqRes.statusCode, 201);
    const planQueue = () => api.inject({
      method: 'GET',
      url: '/v1/admin/plan-requests',
      headers: {authorization: `Bearer ${admin.accessToken}`},
    });
    const beforeDeletion = await planQueue();
    assert.equal(beforeDeletion.statusCode, 200);
    assert(beforeDeletion.json().items.some((/** @type {{id: string}} */ item) => item.id === planReqRes.json().id));

    const reportRes = await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/reports`,
      headers: {authorization: `Bearer ${seekerA.accessToken}`},
      payload: {reason: 'WRONG_PRICE', details: 'Phase 5 report boundary test'},
    });
    assert.equal(reportRes.statusCode, 201);
    const reportId = reportRes.json().id;
    assert.equal((await api.inject({
      method: 'PATCH',
      url: `/v1/admin/reports/${reportId}`,
      headers: {authorization: `Bearer ${moderator.accessToken}`},
      payload: {action: 'BAN', note: 'Moderator must not ban users'},
    })).statusCode, 403);

    // 5. MANDATORY §19.3 DELETE /v1/me 4-FLOW ACCEPTANCE TEST
    const deleteRes = await api.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: {authorization: `Bearer ${listerDel.accessToken}`},
    });
    assert.equal(deleteRes.statusCode, 204);
    const {lockActiveUser}=await import('./src/modules/identity/index.mjs');
    const staleWriter=await pool.connect();
    try { await assert.rejects(lockActiveUser(staleWriter,listerDel.id),{name:'UnauthorizedException'}); }
    finally { staleWriter.release(); }
    const afterDeletion = await planQueue();
    assert.equal(afterDeletion.statusCode, 200);
    assert(!afterDeletion.json().items.some((/** @type {{id: string}} */ item) => item.id === planReqRes.json().id));
    const {rows:[balance]} = await pool.query(`
      SELECT a.status, sum(l.delta)::int AS remaining
      FROM user_plan_assignments a JOIN entitlement_ledger l ON l.assignment_id=a.id
      WHERE a.id=$1 GROUP BY a.id
    `, [assignment.json().id]);
    assert.deepEqual(balance, {status:'REVOKED', remaining:0});

    // §19.3 Flow (1): Old Access & Refresh tokens immediately return 401 + PII anonymized
    assert.equal((await api.inject({method: 'GET', url: '/v1/me', headers: {authorization: `Bearer ${listerDel.accessToken}`}})).statusCode, 401);
    assert.equal((await api.inject({method: 'POST', url: '/v1/auth/refresh', remoteAddress: randomIp(), payload: {refreshToken: listerDel.refreshToken}})).statusCode, 401);
    const {rows: [deletedUser]} = await pool.query('SELECT status, deleted_at, deletion_requested_at, email, phone_e164, password_hash FROM users WHERE id = $1', [listerDel.id]);
    assert.equal(deletedUser.status, 'DELETED');
    assert(deletedUser.deleted_at);
    assert(deletedUser.deletion_requested_at);
    assert.equal(deletedUser.email, null);
    assert.equal(deletedUser.phone_e164, null);
    assert.equal(deletedUser.password_hash, null);

    // §19.3 Flow (2): Owned listing removed from Search, exact pin scrubbed, media revoked, contact-reveal & viewing-requests rejected immediately
    assert.equal((await api.inject({method: 'GET', url: `/v1/public/properties/${listing.ref}`})).statusCode, 410);
    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/contact-reveal`,
      remoteAddress: randomIp(),
      headers: {authorization: `Bearer ${seekerB.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {channel: 'PHONE'},
    })).statusCode, 404);
    assert.equal((await api.inject({
      method: 'POST',
      url: `/v1/properties/${listing.id}/viewing-requests`,
      headers: {authorization: `Bearer ${seekerB.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {slots: [slotTime], contactPhone: '+201099999999'},
    })).statusCode, 404);
    const {rows: [scrubbedRev]} = await pool.query('SELECT content,public_location FROM property_revisions WHERE property_id = $1 LIMIT 1', [listing.id]);
    assert.equal(scrubbedRev.public_location,null);
    assert.equal(scrubbedRev.content?.location?.pin, undefined, 'Exact pin must be scrubbed on account deletion');
    await searchService.indexer.drainOutboxBatch(200);
    const searchAfterDelete = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent(listing.ref)}`,
      remoteAddress: randomIp(),
    });
    assert.equal(searchAfterDelete.statusCode, 200);
    assert.equal(searchAfterDelete.json().items.some((/** @type {{id: string}} */ i) => i.id === listing.id), false);

    // §19.3 Flow (3): Open viewing request cancelled immediately and viewing.changed outbox emitted
    const {rows: [cancelledViewing]} = await pool.query('SELECT status, cancel_reason FROM viewing_requests WHERE id = $1', [viewingId]);
    assert.equal(cancelledViewing.status, 'CANCELLED');
    const {rows: viewingOutbox} = await pool.query("SELECT id FROM outbox_events WHERE aggregate_id = $1 AND event = 'viewing.changed' AND payload->>'action' = 'CANCELLED'", [viewingId]);
    assert(viewingOutbox.length >= 1, 'Expected viewing.changed CANCELLED outbox notification');

    // §19.3 Flow (4): Saved searches & favorites deleted immediately; new matching listing generates ZERO deliveries for deleted user
    assert.equal((await pool.query('SELECT count(*)::int AS c FROM saved_searches WHERE user_id = $1', [listerDel.id])).rows[0].c, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS c FROM favorites WHERE user_id = $1', [listerDel.id])).rows[0].c, 0);

    const {rows: [newProp]} = await pool.query("INSERT INTO properties (owner_id, category_id, purpose) VALUES ($1, 1, 'SALE') RETURNING id, ref", [listerQuota.id]);
    createdPropertyIds.push(newProp.id);
    const {rows: [newRev]} = await pool.query(`
      INSERT INTO property_revisions (property_id, state, content, public_location, price_egp)
      VALUES ($1, 'APPROVED', $2, $3, 2500000) RETURNING id
    `, [newProp.id, {title: `Matching ${uniqueMarker}`, description: 'Post-delete match test'}, {precision: 'AREA_ONLY', areaIds: [1, 17], point: null}]);
    await pool.query("UPDATE properties SET status='PUBLISHED', live_revision_id=$2, expires_at=now()+interval '12 hours' WHERE id=$1", [newProp.id, newRev.id]);
    const evtId = randomUUID();
    await pool.query("INSERT INTO outbox_events (id, event, aggregate_id, payload) VALUES ($1, 'property.published', $2, $3)", [evtId, newProp.id, {
      schemaVersion: 1, eventId: evtId, type: 'property.published', occurredAt: new Date().toISOString(),
      propertyId: newProp.id, version: 2, projection: {
        propertyId: newProp.id, ref: newProp.ref, revisionId: newRev.id, version: 2,
        title: `Matching ${uniqueMarker}`, description: 'Post-delete match test', purpose: 'SALE', categoryId: 1,
        location: {precision: 'AREA_ONLY', areaIds: [1, 17], point: null}, priceEgp: '2500000', rentPeriod: null,
        images: [], expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        canonicalPath: {ar: `/ar/property/${newProp.ref}`, en: `/en/property/${newProp.ref}`},
      },
    }]);
    await consumePublication(newProp.id);
    assert.equal((await pool.query('SELECT count(*)::int AS c FROM saved_search_deliveries WHERE user_id = $1', [listerDel.id])).rows[0].c, 0);

    // 6. Daily property creation limit (10/day -> 11th returns 429 PROPERTY_CREATE_LIMIT, §19.1)
    for (let i = 0; i < 9; i++) {
      const r = await api.inject({
        method: 'POST',
        url: '/v1/me/properties',
        headers: {authorization: `Bearer ${listerQuota.accessToken}`, 'idempotency-key': randomUUID()},
        payload: {purpose: 'RENT', categoryId: 1},
      });
      assert.equal(r.statusCode, 201);
      createdPropertyIds.push(r.json().id);
    }
    const eleventh = await api.inject({
      method: 'POST',
      url: '/v1/me/properties',
      headers: {authorization: `Bearer ${listerQuota.accessToken}`, 'idempotency-key': randomUUID()},
      payload: {purpose: 'RENT', categoryId: 1},
    });
    assert.equal(eleventh.statusCode, 429);
    assert.equal(eleventh.json().code, 'PROPERTY_CREATE_LIMIT');
  } finally {
    if (prevAllowedWeb === undefined) delete process.env.MAKANI_WEB_ORIGIN; else process.env.MAKANI_WEB_ORIGIN = prevAllowedWeb;
    if (prevTotpReq === undefined) delete process.env.ADMIN_TOTP_REQUIRED; else process.env.ADMIN_TOTP_REQUIRED = prevTotpReq;
    if (prevTotpKey === undefined) delete process.env.ADMIN_TOTP_KEY; else process.env.ADMIN_TOTP_KEY = prevTotpKey;
    delete process.env.AUTH_SIGNING_KEY_PREVIOUS;

    await searchService.meili.deleteIndex(indexName).catch(() => {});
    if (createdPropertyIds.length) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM viewing_requests WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM plan_requests WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM property_publication WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM moderation_decisions WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM moderation_locks WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id = ANY($1::uuid[]))', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM property_status_history WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM revision_media WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id = ANY($1::uuid[]))', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM media_assets WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('UPDATE properties SET live_revision_id = NULL, editor_id = NULL WHERE id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM property_revisions WHERE property_id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
      await pool.query('DELETE FROM properties WHERE id = ANY($1::uuid[])', [createdPropertyIds]).catch(() => {});
    }
    if (createdPlanCode) {
      await pool.query('DELETE FROM user_entitlements WHERE user_id=ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM entitlement_ledger WHERE user_id=ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM user_plan_assignments WHERE user_id=ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM plan_requests WHERE user_id=ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM plans WHERE code = $1', [createdPlanCode]).catch(() => {});
    }
    if (createdUserIds.length) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
    }
    await app.close();
    await pool.end();
  }
});
