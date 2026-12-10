# 004 — Tasks (Phase 3: Search, Maps, Public Web & SEO)

- [x] T01 Create `specs/004-search-discovery/{spec,plan,tasks}.md` with master-plan acceptance matrix.
- [x] T02 Add `packages/validation/search.mjs` (Arabic normalization, `calculateMonthlyEquivalentEgp`, Zod schemas for search, facets, clusters, similar, sitemap, reindex) + unit tests.
- [x] T03 Add CASL abilities for `Search` (`read` public, `manage` ADMIN) in `apps/api/src/modules/identity/ability.mjs`.
- [x] T04 Implement `apps/api/src/modules/search/` (Meilisearch client & settings/synonyms, `PropertySearchSource` isolated adapter + Postgres fallback, Valkey L2 cache + Singleflight, Outbox `SearchIndexer` + reconciliation + zero-downtime rebuild, `SearchService`, `SearchController`, `AdminSearchController`) + `apps/api/src/search-worker.mjs`.
- [x] T05 Register `SearchModule` in `apps/api/src/app.mjs`, regenerate `docs/api/openapi.json` and `packages/api-client`, and update `tests/authz-matrix.md` + `apps/api/authz-matrix.test.mjs`.
- [x] T06 Write comprehensive API & integration tests (`apps/api/search.test.mjs`) covering: Arabic/English search, New Cairo vs Fifth Settlement district filter, daily chalet vs monthly apartment, privacy/unpublished isolation, indexer stop + withdrawal + stale event out-of-order protection, rebuild/reconciliation, Postgres fallback, and Singleflight cache.
- [x] T07 Add Phase 3 i18n strings (AR + EN) in `packages/i18n/messages.json` and install `maplibre-gl` in `apps/web`.
- [x] T08 Implement Web SEO infrastructure (`lib/seo.mjs`, `robots.js`, `sitemap.js`, `sitemap-locations.xml`, `sitemap-properties/[page]`, `api/revalidate`, `api/og`, staging `noindex`).
- [x] T09 Implement Web UI pages: enhanced Home quick search (`/[locale]`), hierarchical browse (`/[locale]/[purpose]`, `/[locale]/[purpose]/[category]`, `/[locale]/[purpose]/[category]/[...location]`), free search (`/[locale]/search`), interactive MapLibre map (`/[locale]/map`), and final property details (`/[locale]/property/[ref]/[[...slug]]`).
- [x] T10 Add 500k synthetic dataset generator (`scripts/seed-synthetic-500k.mjs`), k6 scenarios (`infra/k6/{browse,search,spike,soak}.js`), latency benchmark runner (`scripts/benchmark-search.mjs`), and `docs/benchmarks/capacity-ledger.md`.
- [x] T11 Verify `pnpm lint`, `pnpm typecheck`, `pnpm build`, full API test suite, Playwright browser tests, and Lighthouse CI ≥ 90.
