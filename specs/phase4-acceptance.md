# Phase 4 acceptance and evidence

Acceptance criteria are in [005](005-seeker-engagement/spec.md) and [006](006-admin-commercial/spec.md). Use the isolated service settings in the [localhost runbook](../docs/runbooks/phase4-local.md). Run a named API test with `pnpm --filter @makani/api exec node --test <filename>`. Run the browser smoke from the repository root with `node --test apps/api/test-support/phase4-browser.mjs`.

| ID | Master-plan work | Test command input | Implementation and observed evidence |
|---|---|---|---|
| E01 | §24 favorites | `engagement.test.mjs` | PostGIS API passed for favorites, publication visibility and account separation. |
| E02 | §24 saved search | `saved-searches.test.mjs` and [browser smoke](../apps/api/test-support/phase4-browser.mjs) | PostGIS passed for filters, ownership and replay. Chrome saved a search from discovery and reopened it. |
| E03 | §§15.5, 24 instant and daily alerts | `phase4-alerts.test.mjs` | Isolated Mailpit passed: one instant message under concurrent claims and replay, and one Cairo digest containing two matches. |
| E04 | §15.5 price drop and retry after acceptance | `phase4-alerts.test.mjs` | Isolated Mailpit passed: 4.99% suppressed, 5% delivered, and a worker restart after provider acceptance left one message in the inbox. |
| E05 | §24 phone quota, audit and WhatsApp | `contact.test.mjs` and `phase4-commerce.test.mjs` | PostGIS passed for public redaction, replay, 30/day concurrency and audit. The localized listing offers phone and WhatsApp. Hosted Turnstile verification is deferred. |
| E06 | §§15.6, 24 viewing request, slots and transition emails | `viewings.test.mjs` and `phase4-commerce.test.mjs` | PostGIS and Mailpit passed for participant access, race, three-round limit and notification replay. Chrome verified the second slot from the lister and seeker views in English and Arabic. |
| E07 | §§16, 24 grouped reports | `phase4-commerce.test.mjs` | HTTP localhost passed for duplicate submissions, foreign media, group count, Moderator ban denial and public hiding. |
| E08 | §§18.4, 24 lister Leads | `phase4-commerce.test.mjs` | HTTP localhost passed for own lead totals and deduplicated call, reveal and viewing events. |
| E09 | §24 registration through confirmed viewing | `phase4-commerce.test.mjs` and [browser smoke](../apps/api/test-support/phase4-browser.mjs) | HTTP passed from registration to approved listing, actual Mailpit delivery and confirmation. The browser exercised the participant views separately. |
| C01 | §§18.1, 18.4, 24 public packages and private quota | `phase4-commerce.test.mjs` and [browser smoke](../apps/api/test-support/phase4-browser.mjs) | Public comparison and lister quota rendered in Chrome. HTTP passed for one remaining listing slot and two concurrent relists. Paid package indicative prices can be entered in the catalog. |
| C02 | §§16, 18.1, 24 plan and featuring requests | `phase4-commerce.test.mjs` | HTTP passed for a repeated plan request, Admin queue, Moderator denial and decline. Chrome exercised submitting a package. Public featuring requests select an owned published property. |
| C03 | §§16, 18.1, 24 catalog, activation, snapshots and credits | `phase4-commerce.test.mjs` | HTTP passed for catalog creation, retirement, immutable activation terms, concurrent activation, ledger and entitlement totals. Concurrent featuring retries consumed credit once. A foreign lister received 404. |
| C04 | §§18.1, 24 expiry, revocation and search | `phase4-commerce.test.mjs` and `search.test.mjs` | HTTP passed for a single ledger expiry reversal and the associated placement ending. The scheduler registers Cairo reconciliation and expiry work. |
| C05 | §§16, 18.2, 18.4, 24 compound consultation | `phase4-commerce.test.mjs` and [browser smoke](../apps/api/test-support/phase4-browser.mjs) | HTTP and Chrome showed a guest request in the filtered Admin queue. HTTP verified idempotency, role checks, assignment and change to CONTACTED. |
| C06 | §§16, 18.3, 18.4, 24 sponsorship | `sponsorships.test.mjs` | Passed on PostGIS and Valkey for target matching, interaction replay and flush recovery. The staff schedule exposes monthly click and impression totals. |
| C07 | §16 staff metrics | `phase4-commerce.test.mjs` | HTTP verified Cairo-day metrics access, user counts and recorded offline revenue. The metrics screen shows review timing and distributions. |
| C08 | §16 moderation, lease, report actions and media | `property-lifecycle.test.mjs` and `phase4-commerce.test.mjs` | HTTP verified listing approval through the normal lease, report roles and hiding. The split review includes publisher history, map and editable reason presets. Hosted edge purge is deferred. |
| C09 | §16 users, locations, categories, amenities and synonyms | `reference-admin.test.mjs` and `phase4-commerce.test.mjs` | HTTP passed for user and session reads, reference permissions, repeat alias, safe duplicate merge and refusal for referenced sources. The Outbox worker applied and removed a synthetic synonym in real Meilisearch. |
| C10 | §§16, 24 audit, tools, TOTP, and Access | `admin-factor.test.mjs` and `phase4-commerce.test.mjs` | Local HTTP passed for TOTP replay/session expiry, audit read, queue access and Bull Board denial to guests, staff without step-up and Moderators. Chrome rendered the protected queue. Valkey recorded both schedules and completed expiry jobs. Cloudflare Access requires the deployment rehearsal. |
| C11 | §24 full localhost journey through activation and consultation | `phase4-commerce.test.mjs` and [browser smoke](../apps/api/test-support/phase4-browser.mjs) | Full HTTP localhost journey passed using synthetic READY property media metadata, actual review approval, Mailpit, contact reveal, confirmed viewing, staff TOTP, activation and guest consultation. The Chrome smoke passed for saved search, viewing, package activation, quota and guest consultation. |

## Regression

- The Phase 3 contract verifier passed with `node specs/003-property-lifecycle/contracts/verify.mjs`.
- `oasdiff breaking <Phase 3 openapi.json> docs/api/openapi.json --fail-on ERR` reported no breaking changes against commit `2e5467d`.
- The isolated API suite passed with `pnpm --filter @makani/api exec node --test --test-concurrency=1 --test-reporter=dot` (28 tests, including the Mailpit and authz cases). The database integration passed with `pnpm --filter @makani/database test:int` on a fresh PostGIS container.
- `pnpm exec playwright test --workers=1` passed all 10 existing browser regression tests, including Arabic auth and OAuth, location editing, real property photos, search, maps and SEO.
- `pnpm lint --concurrency=1`, `pnpm typecheck --concurrency=1` and `pnpm build --concurrency=1 --force` passed. The full API suite and production builds passed on the repository's pinned Node 26.15.0.
- The localhost media fixture stands in for file upload in the Phase 4 journey. The Phase 2 lifecycle and privacy suite covers media separately.

## Manual verification and captures

1. With the isolated services and workers running, register a synthetic seeker, open discovery with a distinct search filter and save it for instant delivery. Submit and approve a matching lister fixture. Verify its reference in the Mailpit message.
2. Reveal the phone, request an appointment with three Cairo times, confirm the second as the lister and compare both accounts. Captures include `phase4-saved-search-en.png`, `phase4-viewing-lister-en.png` and `phase4-viewing-seeker-ar.png`.
3. Request the Basic package, sign in as Admin, complete local TOTP, activate the grant and open the lister quota. Captures include `phase4-packages-ar.png`, `phase4-admin-plan-en.png` and `phase4-lister-quota-en.png`.
4. Submit a guest consultation from a compound page, open the corresponding Admin filter and update the lead. Captures include `phase4-compound-en.png` and `phase4-admin-compound-en.png`.
5. Repeat privileged calls as a Moderator and an unverified Admin session. Check leases and quotas during concurrent requests. Verify the verified Admin queue in `phase4-admin-queues-en.png`. Repeat package activation, saved-search delivery and sponsor interactions using the original idempotency keys.

## Deployment and rollout

Cloudflare Access, direct-origin restrictions, edge purge and hosted Turnstile/production mail are deployment checks. Keep them deferred until that environment is available and follow the [staff access runbook](../docs/runbooks/phase4-admin-access.md). Mobile Push is scheduled for the mobile phase. The local catalog begins with Free and price-on-request entries until indicative amounts are supplied in Admin. Location merges support same-parent duplicates that have no dependent property revisions, children or consultations.
