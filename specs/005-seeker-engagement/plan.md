# Implementation plan — 005

**Branch** `codex/phase4-engagement-commerce` · **Baseline** Phase 3 merge `2e5467d`.

## Technical context and integration decisions

- Follow the checked-in NestJS ESM controller and repository patterns. Validate with Zod in `packages/validation`, generate OpenAPI and Orval, use the generated SDK from Next.js and localize Arabic/English.
- Phase 1 provides active sessions, roles, verified lister identity and problem details. Phase 1 reference endpoints provide numeric locations and taxonomy. Phase 2 owns publication and review states. Phase 3 owns filter semantics and search indexes.
- Consume `property.published`, `property.updated` and `property.hidden` independently through an engagement checkpoint and current PostgreSQL eligibility. Filter against the discovery contract and respect listing versions and tombstones. Pending edits and private location stay outside matching and email.
- Use transactionally recorded outbox events for viewing notifications and durable mail work. Persist delivery claims and provider keys. Mailpit is the local inbox. Exercise deterministic Message-ID lookup after SMTP acceptance, including delayed visibility. A production adapter needs idempotent submission or reliable acceptance lookup before rollout.
- Keep ownership predicates on private rows, composable keyset cursors and CASL policy checks. Use actor/time indexes and append-only history. Resolve Cairo calendar boundaries with the IANA timezone, while persisting timestamps as UTC instants.
- Run against a dedicated Compose project, ports and synthetic account fixtures. Test pre-existing property drafts, sessions and publication transitions before and after migrations.

## Data and contracts

Favorites have a composite account/listing key. Search stores canonical filter JSON and a hash. Delivery keys follow E03/E04 and store submission state, expiry eligibility and message identity. A reveal has an actor/account-scoped limit and keyed IP hash. A viewing has seeker/owner foreign keys, round-scoped slots, optimistic version and ordered events. Reports enforce uniqueness for both whole listings and image targets. Contact analytics use monthly partitions and action IDs. Public and private boundaries appear in the [handoff](../../docs/runbooks/phase4-antigravity-handoff.md).

## Verification

Use the [acceptance matrix](../phase4-acceptance.md) as the executable evidence ledger. Start isolated infrastructure first. Then run API, database and Playwright paths, inspect the inbox, and capture the two confirmed-viewing views.
