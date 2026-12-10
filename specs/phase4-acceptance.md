# Phase 4 acceptance and evidence

The criteria are in [005](005-seeker-engagement/spec.md) and [006](006-admin-commercial/spec.md). Commands in this first revision identify planned tests. Replace Pending with the observed result and implementation reference per row.

| ID | Master-plan work | Test command or check | Implementation / result |
|---|---|---|---|
| E01 | §24 Favorites | `pnpm --filter @makani/api exec node --test --test-name-pattern=Favorites engagement.test.mjs` | Favorites API and localized web controls. API integration passed against isolated PostGIS. Browser and screenshots pending. |
| E02 | §24 Saved search | `pnpm --filter @makani/api exec node --test --test-name-pattern="Saved search" saved-searches.test.mjs` | Saved search API and localized search controls. PostGIS integration passed for filtering, ownership and replay. Browser and delivery pending. |
| E03 | §§15.5, 24 Instant/daily, unique delivery | `pnpm --filter @makani/api exec node --test --test-name-pattern="New match|Daily digest" phase4-alerts.test.mjs` | Passed on isolated PostGIS and Mailpit. Concurrent publication claims and replay produced one delivery; two matches produced one daily digest. |
| E04 | §15.5 Price drop, crash after acceptance | `pnpm --filter @makani/api exec node --test --test-name-pattern="Price drop|Provider crash" phase4-alerts.test.mjs` | Passed on isolated PostGIS and Mailpit. 4.99% suppressed, 5% delivered, and an exited worker recovered after provider acceptance with one inbox message. |
| E05 | §24 Phone, quota, audit, WhatsApp | `pnpm --filter @makani/api exec node --test --test-name-pattern=Contact contact.test.mjs` | API passed ownership and publication privacy, replay, 30/day concurrency, audit and event redaction. Localized web links added; browser and hosted challenge verification pending. |
| E06 | §§15.6, 24 Viewing slots, events, Cairo | `pnpm --filter @makani/api exec node --test --test-name-pattern=Viewing viewings.test.mjs` | API and Mailpit passed for participant privacy, retry, concurrent confirmation, round limit and Cairo agreement. Arabic and English views available; browser scenario pending. |
| E07 | §§16, 24 Grouped reports | `pnpm --filter @makani/api exec node --test --test-name-pattern=Reports engagement.test.mjs` | Pending |
| E08 | §§18.4, 24 Leads and dashboard | `pnpm --filter @makani/api exec node --test --test-name-pattern=Leads engagement.test.mjs` | Pending |
| E09 | §24 Lifecycle from sign-up to confirmation | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "seeker journey"` | Pending |
| C01 | §§18.1, 18.4, 24 Catalog and quota with free seeker access | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "package comparison"` | Pending |
| C02 | §§16, 18.1, 24 Requests and queue | `pnpm --filter @makani/api exec node --test --test-name-pattern="Plan request" phase4-commerce.test.mjs` | Pending |
| C03 | §§16, 18.1, 24 CRUD, activation, badge/placement, snapshots, ledger | `pnpm --filter @makani/api exec node --test --test-name-pattern="Activate|Placement|Ledger" phase4-commerce.test.mjs` | Pending |
| C04 | §§18.1, 24 Expiry, revocation, search and reconciliation | `pnpm --filter @makani/api exec node --test --test-name-pattern="Expiry|Reconciliation" phase4-commerce.test.mjs` | Pending |
| C05 | §§16, 18.2, 18.4, 24 Compound pages, assignment and closing | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "compound consultation"` | Pending |
| C06 | §§16, 18.3, 18.4, 24 Sponsor targeting and counters | `pnpm --filter @makani/api exec node --test --test-name-pattern=Sponsorship phase4-commerce.test.mjs` | Pending |
| C07 | §16 Dashboard and Cairo-day metrics | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "admin metrics"` | Pending |
| C08 | §16 Moderation, review lease, reports and media | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "moderation and reports"` | Pending; hosted edge purge deferred |
| C09 | §16 Users, locations, categories, amenities, synonyms | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "admin reference and users"` | Pending |
| C10 | §§16, 24 Audit, tools, second factor, Access | `pnpm exec playwright test tests/browser/phase4.spec.mjs -g "admin access and tools"` and [Access checklist](../docs/runbooks/phase4-admin-access.md) | Pending locally; hosted Access deferred |
| C11 | §24 Full local scenario through activation plus consultation | `pnpm exec playwright test tests/browser/phase4.spec.mjs` | Pending |
| Regression | §§24 Phases 0–3 | `node specs/003-property-lifecycle/contracts/verify.mjs`, `pnpm --filter @makani/api test`, `pnpm --filter @makani/database test:int`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, and unchanged browser tests | Pending |

## Manual sequence and screenshots

1. Use a fresh synthetic seeker, verified lister, Moderator and Admin. Start isolated dependencies and API, web, admin and worker processes. Register, save an instant search, approve a matching fixture and open the Mailpit message.
2. Reveal from the property page and propose three times. Confirm the second slot in Leads and compare Cairo times and actor on both screens. Capture saved-search, property and viewing screenshots.
3. Submit a lister package request and capture its confirmation. Activate with a second-factor Admin, inspect ledger, return to the lister quota page and capture both screens.
4. Submit a consultation from the compound page as guest. Locate it by compound/budget in Admin and advance its status. Capture the form and queue along with the moderation split view.
5. Repeat restricted actions as guest, foreign lister and Moderator as applicable. Exercise Arabic RTL and English LTR. Attach sanitized evidence and leave review branches unmerged.
