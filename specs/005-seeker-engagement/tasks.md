# Tasks — 005
## Setup and foundation

- [ ] T001 Configure isolated services in `infra/docker/compose.phase4.yml` and prove the baseline tests.
- [ ] T002 Add shared request/response schemas in `packages/validation/engagement.mjs` and authz matrix entries in `tests/authz-matrix.md`.

## US1 — Favorites and saved-search delivery (E01–E04)

- [ ] T003 [US1] Add favorite and saved-search persistence in `packages/database/schema/engagement.ts` and ownership tests in `apps/api/engagement.test.mjs`.
- [ ] T004 [US1] Wire endpoints via `apps/api/src/modules/engagement/index.mjs` and controls in `apps/web/app/[locale]/account`.
- [ ] T005 [US1] Add delivery/digest persistence and queue handling in `apps/api/src/modules/engagement/alerts.mjs`. Prove replay, versioning, timing and acceptance-boundary crash recovery in `apps/api/phase4-alerts.test.mjs`.

## US2 — Contact and viewing (E05–E06)

- [ ] T006 [US2] Implement guarded contact and lead writes in `apps/api/src/modules/engagement/contact.mjs` and property page controls in `apps/web/app/[locale]/property`.
- [ ] T007 [US2] Add slots, events and concurrency checks in `apps/api/src/modules/engagement/viewings.mjs` and participant screens in `apps/web/app/[locale]/lister/leads` and `apps/web/app/[locale]/account`.

## US3 — Reports and dashboard (E07–E09)

- [ ] T008 [US3] Implement reports and idempotent private lead aggregates in `apps/api/src/modules/engagement/reports.mjs` and `apps/api/src/modules/engagement/leads.mjs`.
- [ ] T009 [US3] Record the seeker-to-viewing flow in `tests/browser/phase4.spec.mjs`. Save evidence against E01–E09 and rerun baseline checks.

T001–T002 precede affected endpoints. T003–T005 deliver the first independent slice. Contact can be reviewed separately from delivery. T008 depends on the engagement and moderation event contracts.
