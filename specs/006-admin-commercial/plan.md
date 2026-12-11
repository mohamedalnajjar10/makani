# Implementation plan — 006

**Branch** `codex/phase4-engagement-commerce` · **Dependencies** Phases 1–3, then the 005 report, event and viewing contracts.

## Technical context and integration decisions

- Extend the current Admin and location reference routes. Reuse the Phase 2 exclusive review lease, media revocation and decisions and the Phase 3 reindex swap path. Keep browser and API gate decisions consistent.
- Apply local TOTP and a recent second-factor grant tied to the staff session. Phase 5 rehearses Cloudflare Access for admin web and protected admin traffic and verifies origin lockdown and IdP MFA. See the [deployment runbook](../../docs/runbooks/phase4-admin-access.md).
- Every plan activation snapshots the catalog terms, locks the request and affected balances, and writes ledger, derived balances, eligible placement/badge, audit and outbox in one transaction. An idempotency input hash distinguishes the same action from reuse with another payload.
- Separate current eligibility checks from the expiry scheduler. Search uses a current feature projection refreshed by outbox and respects effective end times even if the worker is stopped. Bind sponsorship attribution and counter batches to stable IDs and never redirect to an unvalidated URL.
- Source analytics from DB aggregates using Cairo calendar boundaries. Budget and prices use decimal strings in the wire schema. Limit and protect consultation/contact fields and redact admin audit output. Add links to all §16 screens with Arabic and English messages.

## Data and contracts

Plans carry marketing text and indicative prices. Requests reference a plan and optionally a property. Assignments own immutable snapshots and effective dates. Ledger records are append-only and balances are derived and nonnegative. A placement references its grant. Compound leads have a status, assignee and restricted contact fields. Sponsor slots own targeting/date/creative rules and period counters. Use the [handoff](../../docs/runbooks/phase4-antigravity-handoff.md) for paths and states.

## Verification

Use the [acceptance matrix](../phase4-acceptance.md) with isolated Docker, Mailpit, local full-stack fixtures and browser screenshots. Rerun prior browser/API/publication contract tests to catch compatibility regressions. Publish related draft PRs as slices with a clear base, dependency and test evidence.
