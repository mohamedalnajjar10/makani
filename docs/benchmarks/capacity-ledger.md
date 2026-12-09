# Makani Capacity & Performance Benchmark Ledger

Tracks official local and staging benchmark runs against Master Plan Section 4.3 & Section 20.4 (`p95 < 150ms` for Search API, Lighthouse ≥ 90, error rate < 0.5%).

| Date / Phase | Dataset | Load / Method | Cache Hit | Infrastructure | Result (p50 / p95 / Errors) | Est. Monthly Cost | Verdict |
|---|---|---|---|---|---|---|---|
| *MVP Target (Section 20.4)* | 500k listings, 4M photos | 200 VU / ~500 RPS (`infra/k6/search.js` + `browse.js`) | CDN ≥ 70%, Valkey ≥ 60% | 2× API, 1× Worker, PG (2vCPU/4GB), Meili (2vCPU/4GB), Valkey (512MB) | p95 < 150ms, errors < 0.5% | ~$110–150/mo | Baseline target |
| *Phase 3 Local Verification (2026-12-09)* | Isolated Phase 3 fixtures + live Meilisearch v1.60 + Valkey 8 | `node scripts/benchmark-search.mjs 120` (Fastify `app.inject`, 120 cached + 120 uncached queries across AR/EN, district filter, daily/monthly rent, facets, map clusters) | Tested both 100% Valkey L2 hit and 0% (live Meilisearch) | Local Docker (`makani-dev-meilisearch-1`, `makani-dev-valkey-1`, `makani-dev-postgis-1`) | Cached: p50 **7.19ms** / p95 **11.96ms** (max 18.59ms); Uncached Meilisearch: p50 **6.66ms** / p95 **10.91ms** (max 13.43ms); 0% errors | Local Dev (\$0) | **PASS** (< 150ms target); full 500k k6 run deferred to Staging |

## Lighthouse CI Local Results (`http://localhost:3102/ar`)
- **Performance:** 100 / 100 (`1.0`)
- **Accessibility:** 100 / 100 (`1.0`)
- **Best Practices:** 96 / 100 (`0.96`)
- **SEO:** 100 / 100 (`1.0`)

## Deferred Hosted / Staging Verifications
- Full 500,000-document ingestion + multi-VU `k6` (`infra/k6/search.js`, `browse.js`, `spike.js`, `soak.js`) against hosted Staging environment.
- Google Search Console real crawl & indexing verification on Production domain (Staging remains blocked via `MAKANI_ENV=staging` → `Disallow: /` + `noindex, nofollow`).
- End-to-end integration test proving a real Phase 2 admin-approved listing appears in Details, Search, and Map and disappears on withdrawal (pending Phase 2 merge into `main`).
