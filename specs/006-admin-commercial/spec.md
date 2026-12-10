# 006 — Admin and commercial workflows

**Source** · Master plan §§16, 18 and 24, with §§8.7, 10 and 11 for data and permissions.

## User scenarios and testing

- **US1 (P1)** · A lister compares packages and requests a subscription or a spotlight for an owned listing. An administrator records the off-platform agreement and activates entitlements.
- **US2 (P1)** · A visitor requests a consultation from a compound page. Admin assigns the lead, advances it and records the external outcome.
- **US3 (P1)** · Moderators review listings and reports. Administrators use all twelve operational screens with an authenticated second factor.
- **US4 (P2)** · Admin schedules a relevant local or homepage sponsorship and can see its impressions and clicks for the month.

## Functional requirements

- **C01 — Packages (§18.1, §18.4, §24)** · The public comparison displays Free, Basic, Agency and 7/30-day Featuring options with indicative whole-pound prices and benefits. The lister view shows request history and current quota, including the configured free allowance. Browsing and seeker engagement remain free.
- **C02 — Requests (§18.1, §24)** · A lister submits plan ID, contact phone, agency and optional note, with an owned property for featuring. Only the owner can see private history. The admin queue sees a single NEW row after concurrent retries. Public and account flows have zero checkout or receipt-upload controls or API operations.
- **C03 — Activation and ledger (§16, §18.1, §24)** · Admin can manage packages and activate, extend, revoke or adjust with a reason. One transaction records request handling, immutable activation snapshot, append-only ledger, nonnegative derived balances, badge/placement effects where relevant, audit and outbox. Concurrent approvals grant once. Editing a catalog package leaves existing terms intact. Featuring consumes the applicable credit once for an owned eligible listing.
- **C04 — Expiry (§18.1, §24)** · A daily job expires assignments and ends placements, writes a single reversal for unused grants, updates the badge where applicable and queues refresh of affected search projections. Repeats and races with manual processing preserve balances. Nightly reconciliation matches the ledger sum.
- **C05 — Compound pages and leads (§16, §18.2, §18.4, §24)** · The page shows the project, developer, location, price band and eligible units. The form captures name, phone, approximate budget, unit type and purpose. Valid signed-in or guest submission reaches the filtered Admin queue once. The queue supports assignment to a Makani consultant or partner and tracks NEW, CONTACTED, QUALIFIED, ASSIGNED_TO_PARTNER and CLOSED_WON/CLOSED_LOST with audit history.
- **C06 — Sponsorships (§16, §18.3, §18.4, §24)** · Admin edits schedules, targeting, creative and priority for AREA_FEATURED, CATEGORY_SPONSOR and HOME_BANNER. Eligible surfaces render only active matching slots in stable priority order. Unique interaction IDs feed Valkey counters that flush once across retry to PostgreSQL. A month with known fixture interactions produces the same Admin totals.
- **C07 — Dashboard (§16)** · Given seeded activity, Cairo-day counts for new, approved and rejected ads, median review time, new users, leads, recorded off-platform revenue, governorate and category distributions equal fixture totals.
- **C08 — Moderation and reports (§16)** · FIFO is stable within priority, and priority represents new publisher, suspected duplicate and reported listing. Split view presents data, authorized images, map and publisher history. A/C/R invoke existing review actions, rejection reasons are editable, and competing reviewers cannot decide through another active 10-minute lease. Report groups support hide, warn and ban subject to role. Revoking an image removes its origin URL, with hosted purge checked separately.
- **C09 — Users, reference, and synonyms (§16)** · Admin finds users by phone/email/code, updates verification, status, role and trust, and lists/revokes sessions. The location tree supports editing, pinned districts/compounds, aliases and merges. Categories and amenities support activation, ordering and allowed purposes where applicable. Search synonyms support CRUD and audited apply to Meilisearch. Ordinary roles are denied mutations.
- **C10 — Audit, tools and admin access (§16, §24)** · Filters for audit actor/entity/date return redacted before/after changes. Authorized operational tools reindex, clear eligible caches and show protected queue status. Local web and API enforce a recent enrolled second factor for admin routes with replay tests. Deployment rehearsal verifies Cloudflare Access, origin lockdown, issuer/audience, invalid assertion denial and IdP MFA.
- **C11 — Definition of done (§24)** · Starting from E09, the lister sees the confirmed viewing, requests a package and receives the new quota after admin activation. A new compound consultation appears in Admin. Record commands, results, manual steps and key Arabic and English screenshots.

## Key entities

Plan, PlanRequest, UserPlanAssignment, EntitlementLedger, UserEntitlement, FeaturePlacement, CompoundLead, SponsoredSlot, DailySponsorMetric, AdminSecondFactor, AuditLog.

## Assumptions and success criteria

- The catalog uses five SKU codes with both spotlight durations grouped in one comparison column. External amounts used for the dashboard come from an explicit audited off-platform revenue record. Leads and indicative prices carry no inference of revenue.
- All twelve §16 screens are exercised with admissible and denied roles. One localhost run chains E09 into C11 with real PostgreSQL, Valkey, Meilisearch and Mailpit. Hosted access and purge are recorded as deployment validation.
