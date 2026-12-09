import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {SearchService} from './src/modules/search/index.mjs';

const remoteIp = () => `fd10::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

test('Phase 3 search acceptance suite: Arabic/English, containment vs district filter, daily vs monthly rent, privacy, fallback, cache, and outbox/out-of-order indexer', async () => {
  const indexName = `properties_test_${Date.now()}`;
  process.env.MEILISEARCH_INDEX = indexName;
  process.env.SEARCH_SOURCE_MODE = 'fixture';

  const app = await createApp();
  await app.init();
  const api = app.getHttpAdapter().getInstance();
  const searchService = app.get(SearchService);
  searchService.meili.indexName = indexName;

  try {
    // Ensure clean rebuilt index on live Meilisearch
    const rebuild = await searchService.indexer.rebuildIndex();
    assert.equal(rebuild.status, 'reindexed');
    assert(rebuild.indexedCount >= 10, `Expected >=10 published fixtures indexed, got ${rebuild.indexedCount}`);

    // 1. Arabic query: «شقة إيجار التجمع»
    const arRes = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent('شقة إيجار التجمع')}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(arRes.statusCode, 200);
    const arBody = arRes.json();
    assert.equal(arBody.engine, 'meilisearch');
    assert(arBody.items.length >= 1, 'Expected results for «شقة إيجار التجمع»');
    assert(arBody.items.some((/** @type {any} */ item) => item.refCode === 'EG-10492'), 'Expected EG-10492 in Arabic search');

    // 2. English query: «apartment new cairo»
    const enRes = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent('apartment new cairo')}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(enRes.statusCode, 200);
    const enBody = enRes.json();
    assert.equal(enBody.engine, 'meilisearch');
    assert(enBody.items.some((/** @type {any} */ item) => item.refCode === 'EG-10492'), 'Expected Fifth Settlement listing A');
    assert(enBody.items.some((/** @type {any} */ item) => item.refCode === 'EG-10493'), 'Expected Al Rehab listing B');

    // 3. Containment vs strict district filter (Master Plan Section 12.6)
    //    q=New Cairo returns both A (Fifth Settlement) and B (Al Rehab, description says "قريب من التجمع الخامس").
    //    district=fifth-settlement MUST return A and MUST NOT return B.
    const newCairoText = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent('New Cairo')}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(newCairoText.statusCode, 200);
    const ncRefs = newCairoText.json().items.map((/** @type {any} */ i) => i.refCode);
    assert(ncRefs.includes('EG-10492'), 'New Cairo text search should include Fifth Settlement listing A');
    assert(ncRefs.includes('EG-10493'), 'New Cairo text search should include Al Rehab listing B');

    const strictDistrict = await api.inject({
      method: 'GET',
      url: '/v1/search/properties?district=fifth-settlement',
      remoteAddress: remoteIp(),
    });
    assert.equal(strictDistrict.statusCode, 200);
    const districtRefs = strictDistrict.json().items.map((/** @type {any} */ i) => i.refCode);
    assert(districtRefs.includes('EG-10492'), 'Strict fifth-settlement filter must include listing A');
    assert(!districtRefs.includes('EG-10493'), 'Strict fifth-settlement filter MUST NOT include Al Rehab listing B');

    // 4. Daily seasonal chalet (3,000/day => 90,000/month) vs Monthly furnished apartment (15,000/month) (Section 12.3)
    const generalFurnished = await api.inject({
      method: 'GET',
      url: '/v1/search/properties?purpose=RENT&furnishing=FURNISHED&sort=price_asc',
      remoteAddress: remoteIp(),
    });
    assert.equal(generalFurnished.statusCode, 200);
    const gfBody = generalFurnished.json();
    assert.equal(gfBody.priceFieldUsed, 'monthlyEquivalentEgp');
    const aptIdx = gfBody.items.findIndex((/** @type {any} */ i) => i.refCode === 'EG-10492');
    const chaletIdx = gfBody.items.findIndex((/** @type {any} */ i) => i.refCode === 'EG-10494');
    assert(aptIdx !== -1 && chaletIdx !== -1, 'Both monthly apartment and daily chalet must appear');
    assert(aptIdx < chaletIdx, `Monthly 15k apartment (idx=${aptIdx}) must rank before 3k/day (90k eq) chalet (idx=${chaletIdx})`);

    const dailySeasonal = await api.inject({
      method: 'GET',
      url: '/v1/search/properties?purpose=RENT&rentPeriod=DAILY&isSeasonal=true&furnishing=FURNISHED',
      remoteAddress: remoteIp(),
    });
    assert.equal(dailySeasonal.statusCode, 200);
    const dsBody = dailySeasonal.json();
    assert.equal(dsBody.priceFieldUsed, 'priceEgp');
    assert.deepEqual(dsBody.items.map((/** @type {any} */ i) => i.refCode), ['EG-10494']);

    // 5. Privacy & unpublished invariants: no DRAFT/PENDING_REVIEW/SUSPENDED/SOLD, no locationExact
    const allRes = await api.inject({
      method: 'GET',
      url: '/v1/search/properties?limit=40',
      remoteAddress: remoteIp(),
    });
    const allItems = allRes.json().items;
    const hiddenRefs = new Set(['EG-90001', 'EG-90002', 'EG-90003', 'EG-90005']);
    for (const item of allItems) {
      assert(!hiddenRefs.has(item.refCode), `Unpublished listing ${item.refCode} leaked into search`);
      assert(!('locationExact' in item), 'locationExact must never appear in search response');
    }
    const eg10492 = allItems.find((/** @type {any} */ i) => i.refCode === 'EG-10492');
    assert.deepEqual(eg10492.geo, {lat: 30.0081, lng: 31.4905}, 'Must expose approximate locationPublic, not exact');

    // 6. Facets & Map Clusters (bbox + zoom)
    const facetsRes = await api.inject({
      method: 'GET',
      url: '/v1/search/facets?gov=cairo',
      remoteAddress: remoteIp(),
    });
    assert.equal(facetsRes.statusCode, 200);
    assert(facetsRes.json().facets.districtSlug.some((/** @type {any} */ b) => b.value === 'fifth-settlement'));

    const clustersRes = await api.inject({
      method: 'GET',
      url: '/v1/search/map-clusters?bbox=28.0,29.5,32.0,31.5&zoom=10',
      remoteAddress: remoteIp(),
    });
    assert.equal(clustersRes.statusCode, 200);
    const clustersBody = clustersRes.json();
    assert.equal(clustersBody.level, 'city');
    assert(clustersBody.clusters.length >= 2);
    for (const cluster of clustersBody.clusters) {
      assert(!('locationExact' in cluster));
    }

    // 7. Valkey L2 cache + Singleflight coalescing
    const cacheUrl = '/v1/search/properties?purpose=SALE&city=new-cairo';
    const first = await api.inject({method: 'GET', url: cacheUrl, remoteAddress: remoteIp()});
    assert.equal(first.statusCode, 200);
    const second = await api.inject({method: 'GET', url: cacheUrl, remoteAddress: remoteIp()});
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().cached, true, 'Second identical request should hit Valkey L2 cache');

    // 8. PostgreSQL fallback when Meilisearch is unavailable
    searchService.meili.forceUnavailable = true;
    await searchService.cache.invalidateAll();
    const fallbackRes = await api.inject({
      method: 'GET',
      url: `/v1/search/properties?q=${encodeURIComponent('شقة إيجار التجمع')}`,
      remoteAddress: remoteIp(),
    });
    assert.equal(fallbackRes.statusCode, 200);
    assert.equal(fallbackRes.json().engine, 'postgres_fallback');
    assert(fallbackRes.json().items.some((/** @type {any} */ i) => i.refCode === 'EG-10492'));
    searchService.meili.forceUnavailable = false;

    // 9. Mandatory Outbox + Indexer Stop + Withdrawal + Stale Published Event test (Section 12.7)
    searchService.indexer.pause();
    const targetProp = searchService.source.mutateFixtureStatus('EG-10495', 'ARCHIVED', {enqueueEvent: true});
    // Inject an older stale property.published event AFTER the withdrawal event!
    searchService.source.enqueueMemoryOutboxEvent({
      propertyId: targetProp.id,
      eventType: 'property.published',
      priority: 'NORMAL',
      stateVersion: targetProp.stateVersion - 2,
    });

    // While indexer is stopped, live detail route MUST reject immediately with 410 Gone (0ms consistency)
    const detailWhileStopped = await api.inject({
      method: 'GET',
      url: '/v1/search/properties/EG-10495',
      remoteAddress: remoteIp(),
    });
    assert.equal(detailWhileStopped.statusCode, 410, 'Withdrawn listing detail must immediately return 410 Gone');

    // Suspended listing detail MUST return 404 Not Found
    const suspendedDetail = await api.inject({
      method: 'GET',
      url: '/v1/search/properties/EG-90003',
      remoteAddress: remoteIp(),
    });
    assert.equal(suspendedDetail.statusCode, 404, 'Suspended listing detail must return 404');

    // Resume indexer and drain outbox (both HIGH withdrawal + stale NORMAL published event)
    const drainStarted = Date.now();
    searchService.indexer.resume();
    const drained = await searchService.indexer.drainOutboxBatch(50);
    const drainDurationMs = Date.now() - drainStarted;
    assert(drained.processed >= 2);
    assert(drainDurationMs < 5000, `Withdrawal removal took ${drainDurationMs}ms, exceeds 5000ms SLO`);

    // Verify EG-10495 is deleted from Meilisearch and NOT resurrected by the stale event
    const afterDrain = await api.inject({
      method: 'GET',
      url: '/v1/search/properties?q=EG-10495',
      remoteAddress: remoteIp(),
    });
    assert.equal(afterDrain.statusCode, 200);
    assert(!afterDrain.json().items.some((/** @type {any} */ i) => i.refCode === 'EG-10495'),
      'Stale property.published event MUST NOT re-index a withdrawn listing');

    // 10. Reconciliation removes orphaned documents
    const rec = await searchService.indexer.reconcileIndex();
    assert.equal(rec.deletedOrphans, 0);
  } finally {
    await searchService.meili.deleteIndex(indexName).catch(() => {});
    await app.close();
  }
});
