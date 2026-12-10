# Tasks — 006
## Setup and foundation

- [ ] T001 Add commercial validation and matrix rows under `packages/validation/commercial.mjs` and `tests/authz-matrix.md`.

## US1 — Quota, packages and activation (C01–C04)

- [ ] T002 [US1] Add catalog, request, assignment, ledger, balances and placement schema under `packages/database/schema/commercial.ts`.
- [ ] T003 [US1] Wire public package comparison and lister request/history/quota under `apps/web/app/[locale]/packages` and `apps/web/app/[locale]/lister/plans`.
- [ ] T004 [US1] Implement activation, renewal, reversal and expiry in `apps/api/src/modules/commercial/assignments.mjs`. Test snapshots and races in `apps/api/phase4-commerce.test.mjs`.

## US2 — Consultation and assignment (C05)

- [ ] T005 [US2] Build compound pages and guest form under `apps/web/app/[locale]/compounds`, and queue/assignment under `apps/admin/app/[locale]/compound-leads`. Test routing and state transitions.

## US3 — Admin screens and verification (C07–C11)

- [ ] T006 [US3] Add staff 2FA to `apps/api/src/modules/identity` and the Admin app. Cover single use, session expiry and role checks.
- [ ] T007 [US3] Complete dashboards and moderation/report screens under `apps/admin/app/[locale]`, reusing existing review actions and lease rules.
- [ ] T008 [US3] Complete user/session, location, taxonomy, synonym, audit and tools screens under `apps/admin/app/[locale]`. Verify every §16 screen against staff permissions.
- [ ] T009 [US3] Extend `tests/browser/phase4.spec.mjs` with activation and consultation, capture screenshots and update the acceptance evidence.

## US4 — Sponsorship (C06)

- [ ] T010 [US4] Add slot management, placement and usage reporting under `apps/api/src/modules/commercial/sponsorships.mjs`, `apps/admin/app/[locale]/sponsored-slots` and the localized public web surfaces. Verify dedupe through an interrupted flush.

T001 precedes all API slices. T002/T003 precede activation. Compound and sponsorship can each be reviewed separately. Staff 2FA precedes releasing privileged screens. T009 is complete once all local acceptance rows have evidence.
