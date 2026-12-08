# Implementation plan — Egyptian locations and property categories

1. Pin the upstream Tech-Labs snapshot and preserve the MIT notice. Keep curated corrections and verified coordinates separately traceable. Preserve stable source IDs on repeated imports.
2. Add Drizzle reference tables with parent constraints, PostGIS geography and targeted indexes. Apply and reapply migrations in a disposable PostgreSQL 18/PostGIS instance.
3. Seed bilingual categories and amenities. Keep strict draft and submission Zod schemas keyed to category slugs and publish their JSON representations from the same contracts.
4. Add NestJS reference endpoints and CASL policy coverage. Keep admin updates and audit records atomic.
5. Regenerate OpenAPI and Orval, exercise the Expo list against the backend and collect evidence by acceptance ID.
