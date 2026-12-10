import {randomBytes} from 'node:crypto';
import {createApp} from '../apps/api/src/app.mjs';
import {SearchService} from '../apps/api/src/modules/search/index.mjs';

const iterations = Number.parseInt(process.argv[2] || '100', 10);
process.env.SEARCH_SOURCE_MODE = 'fixture';

const app = await createApp();
await app.init();
const api = app.getHttpAdapter().getInstance();
const searchService = app.get(SearchService);
await searchService.indexer.rebuildIndex();

const scenarios = [
  {name: 'ar_fifth_settlement_rent', url: `/v1/search/properties?q=${encodeURIComponent('شقة إيجار التجمع')}`},
  {name: 'en_apartment_new_cairo', url: `/v1/search/properties?q=${encodeURIComponent('apartment new cairo')}`},
  {name: 'strict_district_filter', url: '/v1/search/properties?district=fifth-settlement'},
  {name: 'daily_vs_monthly_furnished', url: '/v1/search/properties?purpose=RENT&furnishing=FURNISHED&sort=price_asc'},
  {name: 'facets_cairo', url: '/v1/search/facets?gov=cairo'},
  {name: 'map_clusters', url: '/v1/search/map-clusters?bbox=28.5,29.5,32.2,31.4&zoom=10'},
];

/** @param {number[]} values @param {number} p */
function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

const uncachedDurations = [];
const cachedDurations = [];

try {
  // Warmup
  for (const s of scenarios) {
    await api.inject({method: 'GET', url: s.url, remoteAddress: `fd20::${randomBytes(2).toString('hex')}:1`});
  }

  for (let i = 0; i < iterations; i++) {
    const s = scenarios[i % scenarios.length];
    const ip = `fd21::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

    // Cached measurement
    const t0 = performance.now();
    const resCached = await api.inject({method: 'GET', url: s.url, remoteAddress: ip});
    const dCached = performance.now() - t0;
    if (resCached.statusCode !== 200) throw new Error(`Cached failed: ${resCached.statusCode}`);
    cachedDurations.push(dCached);

    // Uncached measurement (cache invalidated before query)
    await searchService.cache.invalidateAll();
    const t1 = performance.now();
    const resUncached = await api.inject({method: 'GET', url: s.url, remoteAddress: ip});
    const dUncached = performance.now() - t1;
    if (resUncached.statusCode !== 200) throw new Error(`Uncached failed: ${resUncached.statusCode}`);
    uncachedDurations.push(dUncached);
  }

  console.log(JSON.stringify({
    iterations,
    targetP95Ms: 150,
    cached: {
      p50Ms: percentile(cachedDurations, 50),
      p95Ms: percentile(cachedDurations, 95),
      maxMs: percentile(cachedDurations, 100),
      pass: percentile(cachedDurations, 95) < 150,
    },
    uncachedMeilisearch: {
      p50Ms: percentile(uncachedDurations, 50),
      p95Ms: percentile(uncachedDurations, 95),
      maxMs: percentile(uncachedDurations, 100),
      pass: percentile(uncachedDurations, 95) < 150,
    },
  }, null, 2));
} finally {
  await app.close();
}
