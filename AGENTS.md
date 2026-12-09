# Makani — Egyptian Real-Estate Platform

## Stack
pnpm + Turborepo monorepo. Node 26.14.0. NestJS 11 on Fastify (apps/api), Next.js App Router (apps/web, apps/admin),
Expo (apps/mobile). PostgreSQL 18 + PostGIS via Drizzle (packages/database). Meilisearch. Valkey + BullMQ. Cloudflare R2.

## Commands
- Install: `pnpm install`
- Dev infra: `docker compose -f infra/docker/compose.dev.yml up -d`
- Dev all: `pnpm turbo run dev`
- Test one package: `pnpm --filter @makani/api test`
- Integration: `pnpm --filter @makani/database test:int` (needs Docker)
- Migrations: `pnpm --filter @makani/database db:generate` then `db:migrate`
- Regenerate client after API change: `pnpm --filter @makani/api api:openapi && pnpm --filter @makani/api-client generate`
- Before PR: `pnpm lint && pnpm typecheck && pnpm build`

## Non-negotiables
1. Validation schemas live in packages/validation (Zod). Never hand-write API types in apps.
2. Every endpoint: CASL policy + row-level ownership check in service + authz-matrix test row.
3. Return 404 (not 403) for private resources the user does not own.
4. No cross-module imports except from `modules/<name>/index.ts`.
5. Side effects (search, media, notifications) only via outbox_events in the same transaction.
6. No OFFSET pagination on private lists; use keyset (cursor).
7. Migrations: expand/contract, `CREATE INDEX CONCURRENTLY`, `lock_timeout`. Never edit applied migrations.
8. All user-facing strings via i18n (ar default, RTL). Use Tailwind logical properties (ms/me/ps/pe/start/end).
9. Prices: `price_egp` bigint whole pounds (no in-site payments).
10. Never log secrets, OTPs, tokens, full phone numbers.

## PR rules (also for Codex review)
- Small PRs (< 400 changed lines excluding generated code).
- Flag: missing authz test, N+1 risk, missing index, breaking OpenAPI change, untranslated strings, secrets.
- Conventional Commits.

## Docs
Architecture ADRs: docs/architecture. Design System & Per-Phase UI Reference (Figma Source of Truth, Phases 0–7): docs/design. Runbooks: docs/runbooks. Specs: specs/.
