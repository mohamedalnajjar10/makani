# 004 — Implementation Plan (Phase 3: Search, Maps, Public Web & SEO)

## Architecture Decisions

1. **Contract-First Validation (`packages/validation/search.mjs`):**
   - Exports `normalizeArabicText(value)`, `calculateMonthlyEquivalentEgp(priceEgp, rentPeriod)`, `searchPropertiesQuery`, `searchPropertiesResponse`, `searchFacetsResponse`, `mapClustersQuery`, `mapClustersResponse`, `publicPropertySummary`, `similarPropertiesResponse`, `sitemapEntriesResponse`, and `reindexResponse`.
   - Consumed by `apps/api` (NestJS Swagger/OpenAPI), `packages/api-client` (Orval), and `apps/web` (Next.js App Router).

2. **Phase 2 Parallel Isolation (`PropertySearchSource` Adapter):**
   - Located in `apps/api/src/modules/search/source.mjs`.
   - Interface methods: `listPublishedForIndexing()`, `getLivePropertyState(idOrRef)`, `findByRefCode(refCode)`, `fallbackSearch(query)`, `fallbackFacets(query)`, `fallbackClusters(query)`, `claimOutboxEvents(limit)`, `markOutboxProcessed(ids)`.
   - **Auto-detection:** Checks whether PostgreSQL already has the Phase 2 `properties` + `property_revisions` + `outbox_events` tables. When present (post-Phase 2 merge), reads directly from PostgreSQL; until then, runs against a rich, deterministic, isolated Phase 3 fixture store (supporting mutations for withdrawal/suspension/stale-event acceptance tests without touching Phase 2 migrations).

3. **Meilisearch Index & Indexer (`apps/api/src/modules/search/meilisearch.mjs`, `indexer.mjs`, `apps/api/src/search-worker.mjs`):**
   - Direct HTTP client using Node 26 native `fetch` (zero extra heavy dependency, full control over `swapIndexes`, task polling, timeouts, and error fallback).
   - `SearchIndexer` enforces:
     - Priority ordering (`HIGH` delete/withdraw/suspend before `NORMAL` publish).
     - Live state verification from `PropertySearchSource` before writing to Meilisearch.
     - `stateVersion` monotonicity check so out-of-order `property.published` events never overwrite or resurrect withdrawn/suspended listings.
     - `reconcileIndex()` and zero-downtime `rebuildIndex()` (`properties_v_<ts>` → verify → `swapIndexes` → delete old).

4. **Valkey L2 Cache + Singleflight (`apps/api/src/modules/search/cache.mjs`):**
   - Uses `ioredis` against Valkey (`VALKEY_URL` / `redis://127.0.0.1:16379`).
   - In-process `Map<string, Promise<unknown>>` for Singleflight request coalescing.
   - TTL jitter (`±10%`) and namespace version bump / prefix invalidation on reindex or withdrawal.

5. **Web Public Discovery & SEO (`apps/web/`):**
   - Uses `@makani/api-client` + `@makani/ui` + `@makani/i18n/messages.json` with Tailwind logical properties (`ms/me/ps/pe/start/end`).
   - `maplibre-gl` loaded client-side via `next/dynamic({ssr: false})` for `/[locale]/map` and approximate ~300m privacy circle on `/[locale]/property/[ref]/[[...slug]]`.
   - SEO helper library (`apps/web/lib/seo.mjs`) centralizes `canonical`, `hreflang` (`ar-EG`, `en`, `x-default`), staging `noindex` detection (`MAKANI_ENV=staging` / `NEXT_PUBLIC_APP_ENV=staging`), thin-page `< 3` `noindex`, and JSON-LD builders (`RealEstateListing`, `Offer`, `Place`/`GeoCoordinates`, `BreadcrumbList`).
   - Sitemaps: `apps/web/app/sitemap.js`, `apps/web/app/sitemap-locations.xml/route.js`, `apps/web/app/sitemap-properties/[page]/route.js`, `apps/web/app/robots.js`, `apps/web/app/api/revalidate/route.js`, and `apps/web/app/api/og/route.jsx`.

6. **Load & Benchmark Suite:**
   - `scripts/seed-synthetic-500k.mjs` generates 500,000 realistic Egyptian properties (Arabic + English) across governorates/cities/districts/categories and supports batched Meilisearch ingestion or NDJSON export.
   - `infra/k6/{browse,search,spike,soak}.js` implements Section 20.3 load scenarios.
   - `docs/benchmarks/capacity-ledger.md` records local p50/p95 latency measurements, Lighthouse scores, and deferred staging/production checks.
