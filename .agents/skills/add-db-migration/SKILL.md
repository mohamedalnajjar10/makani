---
name: add-db-migration
description: Create or verify a Drizzle SQL migration for Makani PostgreSQL.
---

Generate SQL from the schema, inspect operations and locks, then apply the migration to a disposable database. Update seeds when the schema change affects them. Use the migration rules under `.agents/rules` for expansion, backfill, and contraction.

For a custom nontransactional statement such as `CREATE INDEX CONCURRENTLY`, verify that the migration runner supports it outside a transaction. The existing Drizzle runner wraps migrations in a transaction. Keep previously applied migration files intact.
