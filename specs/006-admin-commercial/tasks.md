# Tasks — 006
## Setup and foundation

- [x] T001 Add commercial and staff validation in `packages/validation` and the corresponding authorization matrix.

## US1 — Quota, packages and activation (C01–C04)

- [x] T002 Add catalog, request, assignment, ledger, balance and placement persistence.
- [x] T003 Wire catalog comparison, plan and placement requests, quota and history.
- [x] T004 Implement activation, grant management, expiry, placement processing and concurrent quota checks.

## US2 — Consultation and assignment (C05)

- [x] T005 Test compound pages, guest consultation, queue filtering, assignment and state changes.

## US3 — Admin screens and verification (C07–C11)

- [x] T006 Add staff 2FA and verify the per-session role and replay protections locally.
- [x] T007 Build metrics, moderation and reporting surfaces with existing review lease and media operations.
- [x] T008 Build user/session, location, taxonomy, synonym, audit and tools screens. Covered staff permission boundaries in the local matrix.
- [x] T009 Record the ordered HTTP journey, browser screenshots from the participant and commercial flows, and the [phase acceptance table](../phase4-acceptance.md).
- [ ] T011 Validate hosted Access, edge media purge, Turnstile and mail provider during deployment.

## US4 — Sponsorship (C06)

- [x] T010 Add targeting, schedule management and monthly analytics. Verify interaction dedupe and interrupted flush in `sponsorships.test.mjs`.

Staff 2FA applies to privileged screens. See the [phase acceptance table](../phase4-acceptance.md) for test coverage, the local data fixture and rollout dependencies.
