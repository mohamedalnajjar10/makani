# Makani Capacity & Performance Benchmark Ledger

Tracks official local and staging benchmark runs against Master Plan Section 4.3 & Section 20.4 (`p95 < 150ms` for Search API, Lighthouse ≥ 90, error rate < 0.5%).

| Date / Phase | Dataset | Load / Method | Cache Hit | Infrastructure | Result (p50 / p95 / Errors) | Est. Monthly Cost | Verdict |
|---|---|---|---|---|---|---|---|
| *MVP Target (Section 20.4)* | 500k listings, 4M photos | 200 VU / ~500 RPS (`infra/k6/search.js` + `browse.js`) | CDN ≥ 70%, Valkey ≥ 60% | 2× API, 1× Worker, PG (2vCPU/4GB), Meili (2vCPU/4GB), Valkey (512MB) | p95 < 150ms, errors < 0.5% | ~$110–150/mo | Baseline target |
| *Phase 3 Local Verification (2026-12-09)* | Isolated Phase 3 fixtures + live Meilisearch v1.60 + Valkey 8 | `node scripts/benchmark-search.mjs 120` (Fastify `app.inject`, 120 cached + 120 uncached queries across AR/EN, district filter, daily/monthly rent, facets, map clusters) | Tested both 100% Valkey L2 hit and 0% (live Meilisearch) | Local Docker (`makani-dev-meilisearch-1`, `makani-dev-valkey-1`, `makani-dev-postgis-1`) | Cached: p50 **7.19ms** / p95 **11.96ms** (max 18.59ms); Uncached Meilisearch: p50 **6.66ms** / p95 **10.91ms** (max 13.43ms); 0% errors | Local Dev (\$0) | **PASS** (< 150ms target); full 500k k6 run deferred to Staging |
| *Phase 5 Isolated k6 — `search.js` (2026-12-10, SHA `2e5467d`)* | 25,011 docs (`properties_p5`: 25k synthetic + 11 fixtures) | `grafana/k6` `infra/k6/search.js` (50→100 VUs, 2m, 32,763 reqs, **273.0 RPS**) | Valkey session hit rate **99.96%** (323,309 hits / 127 misses) | Isolated `makani-p5` (1× API `--max-old-space-size=512` → PgBouncer `transaction` pool 15 → PG18, Meili v1.60, Valkey 8) | p50 **5.07ms** / p95 **8.19ms** / **0.00% errors** | Local Dev (\$0) | **PASS** (`p95 < 150ms`, `errors < 0.5%`); full 500k run deferred to Staging |
| *Phase 5 Isolated k6 — `spike.js` (2026-12-10, SHA `2e5467d`)* | 25,011 docs + `EG-10492` | `grafana/k6` `infra/k6/spike.js` (20→200 VUs 10× spike, 1m, 124,579 reqs, **2,076.2 RPS**) | Valkey L2 absorbed spike | Same isolated `makani-p5` single API instance | p50 **44.23ms** / p95 **84.37ms** (max 153.01ms) / **0.00% errors** | Local Dev (\$0) | **PASS** (no crash, 0% errors at >2,000 RPS) |
| *Phase 5 Isolated k6 — `soak.js` local window (2026-12-10, SHA `2e5467d`)* | 25,011 docs | `grafana/k6` `infra/k6/soak.js` (`VUS=25, DURATION=45s`, 2,225 reqs, **49.2 RPS**) | Valkey L2 active | Same isolated `makani-p5` | p50 **6.04ms** / p95 **11.68ms** (max 61.06ms) / **0.00% errors** | Local Dev (\$0) | **PASS (local window)**; full 2h Staging soak deferred to hosted Staging |
| *Phase 5 Isolated k6 — `create-listing.js` (2026-12-10, SHA `2e5467d`)* | Live PG18 + MinIO + Sharp `property-worker` | `grafana/k6` `infra/k6/create-listing.js` (2 VUs × 2 iters: login + draft + **8 presigned PNG uploads** + READY poll + patch + SUBMIT; 124 HTTP reqs, 116/116 checks) | N/A (write path) | Isolated `makani-p5` + `property-worker` | HTTP p50 **11.69ms** / p95 **52.45ms**; **8 photos READY p95 = 1.37s** (avg 1.32s) / **0.00% errors** | Local Dev (\$0) | **PASS** (`< 30s` media SLA, 0% errors) |
| *Phase 5 Isolated k6 — `browse.js` (2026-12-10, SHA `2e5467d`)* | Next.js 16 SSR (`apps/web`, 1 local node, no CDN/ISR edge cache) | `grafana/k6` `infra/k6/browse.js` (40→80 VUs, 2m, 11,629 reqs, **96.7 RPS**) | No CDN/L1 cache on reference API | 1× local Next.js + 1× API + `makani-p5` | p50 **133.99ms** / p95 **408.87ms** / **0.00% errors** | Local Dev (\$0) | **NEEDS L1/CDN CACHING** (0% errors, but single-node uncached SSR exceeded 300ms p95; see `pg_stat_statements` below) |

## Phase 5 `pg_stat_statements` & PgBouncer Findings (2026-12-10, SHA `2e5467d`)
Captured immediately after the isolated 5-scenario k6 suite (API connected via **PgBouncer `transaction` mode**, `DEFAULT_POOL_SIZE=15`, `MAX_CLIENT_CONN=200`, `idle_in_transaction_session_timeout=60s`):
- **All SQL queries remained sub-millisecond in PostgreSQL** (`mean_exec_time` `0.02ms–0.10ms`, `max_exec_time ≤ 1.07ms` on read queries; auth `FOR UPDATE` / `refresh_tokens` insert `3.0–9.2ms` mean). Zero N+1 patterns or missing index full-table scans detected.
- **Top hot-spot identified (`browse.js` bottleneck):**
  - `categories` lookup called **9,721 times** (`mean 0.05ms`, total `520.45ms`)
  - `governorates` lookup called **5,838 times** (`mean 0.09ms`, total `539.07ms`)
  - `cities` / `districts` lookups called **1,944 times** each (`mean 0.05–0.10ms`)
- **Actionable Recommendation (recorded in `docs/phase-5/coordination-notes.md`):** Add in-process L1 `lru-cache` (60s TTL, Master Plan §20.1) for `/v1/categories` and `/v1/locations/*` + CDN `Cache-Control: public, s-maxage=3600, stale-while-revalidate=60` and ISR on public browse pages in Staging/Production to bring `browse.js` p95 well under `< 150ms`.

## Lighthouse CI Local Results (`http://localhost:3102/ar`)
- **Performance:** 100 / 100 (`1.0`)
- **Accessibility:** 100 / 100 (`1.0`)
- **Best Practices:** 96 / 100 (`0.96`)
- **SEO:** 100 / 100 (`1.0`)

## Phase 2 + Phase 3 Live Integration Verification (2026-12-09)
- **Contract verification:** `node specs/003-property-lifecycle/contracts/verify.mjs` — **PASS**.
- **Real E2E flow (`apps/api/phase2-phase3-integration.test.mjs`):** Lister creates draft via Phase 2 API → attaches READY media → submits → Admin locks & approves → Phase 3 Search Indexer consumes real `outbox_events` → **exact same listing appears in Details (`GET /v1/public/properties/:ref`), Search (`GET /v1/search/properties`), and Map (`GET /v1/search/map-clusters`) with quantized approximate `public_location` only (never `exactPin`)** → Lister withdraws while indexer is paused → Details immediately returns `410` → Indexer resumes & drains `property.hidden` + replays stale `property.published` → Listing disappears from Search and Map within `< 5s` and is never re-indexed. **PASS**.

## Deferred Hosted / Staging Verifications
- Full 500,000-document ingestion + multi-VU `k6` (`infra/k6/search.js`, `browse.js`, `spike.js`, `soak.js`) against hosted Staging environment.
- Google Search Console real crawl & indexing verification on Production domain (Staging remains blocked via `MAKANI_ENV=staging` → `Disallow: /` + `noindex, nofollow`).
