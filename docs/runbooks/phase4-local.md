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
