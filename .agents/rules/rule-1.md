---
trigger: model_decision
description: Apply when creating or editing database schema, Drizzle schema files, or SQL migrations.
---
# Safe PostgreSQL migrations
- Generate with drizzle-kit, review SQL, never edit an applied migration.
- Expand → migrate (batched backfill ≤ 5k rows/tx) → contract in a later release.
- Indexes on large tables: separate migration file, `CREATE INDEX CONCURRENTLY`, no transaction.
- Start each migration with `SET lock_timeout = '5s';`.
- PostGIS: geography(Point,4326) + GIST; validate lat/lng ranges for Egypt (lat 22–31.7, lng 24.7–37).
- Add/adjust seed + integration test for every schema change.
