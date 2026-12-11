# Tasks — 005
## Setup and foundation

- [x] T001 Configure isolated services in `infra/docker/compose.phase4.yml` and run baseline integration tests.
- [x] T002 Add shared engagement, contact, viewing and reporting validation in `packages/validation` and update `tests/authz-matrix.md`.

## US1 — Favorites and saved-search delivery (E01–E04)

- [x] T003 Add favorite and saved-search persistence and owner-only tests in `engagement.test.mjs` and `saved-searches.test.mjs`.
- [x] T004 Wire endpoints via `apps/api/src/modules/engagement/index.mjs` and bilingual web controls.
- [x] T005 Prove timing, replay, the price drop boundary and crash recovery in `phase4-alerts.test.mjs` against Mailpit.

## US2 — Contact and viewing (E05–E06)

- [x] T006 Implement guarded contact and analytics events and listing controls.
- [x] T007 Add slots, events, race checks and local notifications with the participant views under lister Leads and the seeker account.

## US3 — Reports and dashboard (E07–E09)

- [x] T008 Implement reports and idempotent private lead aggregates.
- [x] T009 Capture the participant browser flow, run the HTTP seeker-to-viewing scenario and record commands and results in the [phase acceptance table](../phase4-acceptance.md).

T001–T002 precede affected endpoints. T003–T005 deliver the first slice. Contact and delivery are independently reviewable. T008 depends on engagement and moderation contracts.
