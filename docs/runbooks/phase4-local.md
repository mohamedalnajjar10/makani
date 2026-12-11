# Local Phase 4 environment

Run from the Phase 4 checkout. Compose prefixes containers and volumes with `makani-phase4`. Use synthetic data only.

```powershell
docker compose -p makani-phase4 -f infra/docker/compose.dev.yml -f infra/docker/compose.phase4.yml up -d --wait
$env:DATABASE_URL = 'postgres://makani:makani_dev@127.0.0.1:35432/makani_dev'
$env:VALKEY_URL = 'redis://127.0.0.1:36379'
$env:MEILISEARCH_URL = 'http://127.0.0.1:37700'
$env:MEILI_MASTER_KEY = 'makani_local_dev_only'
$env:PROPERTY_S3_ENDPOINT = 'http://127.0.0.1:39000'
$env:PORT = '4302'
$env:MAKANI_API_URL = 'http://127.0.0.1:4302'
pnpm --filter @makani/database db:migrate
```

Reserve 4300 for web, 4301 for admin and 4302 for API. Mailpit receives SMTP on port 31025 and serves the inbox at [localhost:38025](http://127.0.0.1:38025/). Copy the local-only credentials from the development templates where a process requires them. See the [acceptance matrix](../../specs/phase4-acceptance.md) for fixtures and cases.

## Saved-search email

Set `MAILPIT_URL=http://127.0.0.1:38025` and `MAKANI_WEB_ORIGIN=http://127.0.0.1:4300` alongside the database URL. Run `pnpm --filter @makani/api engagement:worker`. Use `--once` to drain ready work and exit. Instant alerts are eligible immediately. Daily mail groups matches collected on a Cairo calendar day, then becomes eligible at 08:00 the following day in Cairo. The Mailpit volume retains messages and suppresses duplicate Message-IDs across worker restarts.

Run `pnpm --filter @makani/api exec node --test phase4-alerts.test.mjs` with the isolated endpoints. The test uses synthetic recipients and terminates a worker after Mailpit accepts a message. It advances the expired claim in PostgreSQL and verifies that the recovering worker records success with exactly one inbox message.

Hosted mail needs a production transport with acceptance lookup or provider idempotency. The Mailpit adapter is for localhost development and integration tests. [Mailpit runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/)

## Review the localhost journey

Keep the commands in the Phase 4 checkout and use the environment above. On an empty database, load the reference data before starting the fixtures.

```powershell
$env:MAILPIT_URL = 'http://127.0.0.1:38025'
node specs/003-property-lifecycle/contracts/verify.mjs
pnpm --filter @makani/api exec node --test --test-concurrency=1 --test-reporter=spec
pnpm --filter @makani/database test:int
```

The full HTTP journey lives in `apps/api/phase4-commerce.test.mjs`. It starts its own local API, enrolls synthetic staff, uses the normal review lease and approval, and inspects the name and listing reference delivered to the isolated mailbox. It seeds READY media metadata for approval. Property lifecycle tests exercise the media files separately.

For the browser journey, start the API on 4302 and the web and admin on 4300 and 4301 in separate terminals. Set `MAKANI_WEB_ORIGIN=http://127.0.0.1:4300` and `MAKANI_ADMIN_ORIGIN=http://127.0.0.1:4301`. Start the API with `ADMIN_TOTP_REQUIRED=1`, a synthetic random 32-byte hexadecimal `ADMIN_TOTP_KEY` and a different synthetic `AUTH_SIGNING_KEY`. Reuse those values for that API process only.

```powershell
pnpm --filter @makani/api start
pnpm --filter @makani/web exec next dev --webpack -p 4300
pnpm --filter @makani/admin exec next dev --webpack -p 4301
node --test apps/api/test-support/phase4-browser.mjs
```

Set `PHASE4_SCREENSHOTS` to save PNG evidence and `CHROME_PATH` to use a locally installed Chrome instead of Playwright-managed Chromium.

If Windows reserves the default application ports, set `PHASE4_WEB_PORT`, `PHASE4_ADMIN_PORT` and `PHASE4_API_PORT` to the alternate loopback ports. Use those same ports when starting the servers and setting `MAKANI_API_URL` and origin variables.

## Commercial operations

Run `pnpm --filter @makani/api commerce:expire --watch` for the minute-based expiry and sponsorship flush and for nightly ledger reconciliation in Cairo. Run `pnpm --filter @makani/api commerce:expire` for a manual pass. Under the verified admin session, **Operations → Tools** exposes Outbox counts, the search-cache operation, reindexing and the read-only Bull Board for the actual commercial scheduler. Queue jobs have empty business payloads. Verify that anonymous sessions and Moderators are denied before opening the board.
