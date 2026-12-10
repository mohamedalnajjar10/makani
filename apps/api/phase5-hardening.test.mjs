import assert from 'node:assert/strict';
import {createHash, randomBytes, randomInt, randomUUID} from 'node:crypto';
import {Writable} from 'node:stream';
import {test} from 'node:test';
import {SignJWT} from 'jose';
import pg from 'pg';
import sharp from 'sharp';
import {createApp, scrubSensitiveText} from './src/app.mjs';
import {resolveClientIp} from './src/modules/identity/index.mjs';
import {createDevBuckets, propertyPool, relayPropertyEvent} from './src/modules/properties/index.mjs';
import {SearchService} from './src/modules/search/index.mjs';

const randomIp = () => `fd55::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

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
    await propertyPool.end().catch(() => {});
  }
});
