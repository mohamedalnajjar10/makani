# Phase 4 contract handoff to Antigravity

The first contract handoff for Phase 5 test preparation is commit `90c45d8b461115025b083c49e3c672ebd8861593`. The Phase 3 base is `2e5467d`. The table records the original contract. The implemented updates are below it, and the [acceptance matrix](../../specs/phase4-acceptance.md) records verification.

| Surface | Planned /v1 operations | Roles and states |
|---|---|---|
| Saved items and email | `GET /me/favorites`, `GET/PUT/DELETE /me/favorites/:propertyId`, `GET/POST /me/saved-searches`, `GET/PATCH/DELETE /me/saved-searches/:id` | Active account, owner-scoped. INSTANT/DAILY email. NEW_MATCH and PRICE_DROP; SENDING → SENT with stable provider key and reconciliation of ambiguous acceptance. |
| Contact and reports | `POST /properties/:id/contact-reveal`, `POST /properties/:id/lead-events`, `POST /properties/:id/reports`, `GET/PATCH /admin/reports` | Active account, 30 reveals per Cairo day, private response. Moderator triages; admin handles account bans. Event types VIEW_PHONE, WHATSAPP_CLICK, CALL_CLICK, VIEWING_REQUEST, SHARE. |
| Viewings and leads | `POST /properties/:id/viewing-requests`, `GET /me/viewing-requests`, `GET /my/viewing-requests`, `POST /viewing-requests/:id/{propose-slots,confirm,cancel,decline}`, `GET /my/properties/:id/stats` | Seeker and owning lister. REQUESTED → ALTERNATIVE_PROPOSED or CONFIRMED or DECLINED. Either participant may cancel or reschedule when eligible. Mutations carry expected version. Three rounds maximum. |
| Plans | `GET /plans`, `POST /plan-requests`, `GET /me/plan-requests`, `GET /me/entitlements`, `POST /my/properties/:id/feature`, `CRUD /admin/plans`, `GET/PATCH /admin/plan-requests`, `POST /admin/users/:id/plan-assignments` | Catalog public. Requests owned by lister. Admin-only activation. Assignment ACTIVE/EXPIRED/REVOKED. Placement SCHEDULED/ACTIVE/ENDED/REVOKED. Ledger GRANT/CONSUME/RELEASE/REVOKE/EXPIRE/ADJUST. |
| Compound and sponsor | `GET /compounds/:slug`, `POST /compounds/:id/leads`, `GET/PATCH /admin/compound-leads`, `GET /sponsored-slots`, `POST /sponsored-slots/:id/click`, `CRUD /admin/sponsored-slots` | Public catalog and consultation. Staff assignment is ADMIN. Lead stages NEW, CONTACTED, QUALIFIED, ASSIGNED_TO_PARTNER, CLOSED_WON, CLOSED_LOST. |
| Staff | Existing moderation, media revoke, locations, categories and search reindex. Additional `/admin/users`, `/admin/synonyms`, `/admin/analytics`, `/admin/audit-logs`, `/admin/tools`. | MODERATOR handles review/report. ADMIN handles management and operations. API requires a second factor. Deployment also gates with Cloudflare Access. |

Outbox inputs are Phase 2 `property.published`, `property.updated`, `property.hidden` with version ordering and a separate engagement checkpoint. Proposed Phase 4 events are `saved_search.delivery_requested`, `viewing.changed` and `feature_placement.changed`, all versioned with stable IDs. Notification and analytics payloads carry references for authorized reads. Keep phones, tokens and private coordinates out of event payloads and logs.

Rerun after merge

1. Register → save filters → approve a matching listing → Mailpit → reveal → propose three slots → lister confirms slot two. Compare Cairo time and audit actor in both accounts.
2. Replay publication; change copy; approve 4.99% and 5% drops from the last sent price; crash after provider acceptance and recover. Check one message and current visibility.
3. Test cross-account 404 and race viewing transitions, reveal quota, admin review leases and activation. Verify 2FA expiry and role matrix.
4. Request a plan → activate once → edit catalog → consume → expire or revoke. Verify retained snapshot, ledger and search changes. Submit a guest consultation and progress it in the targeted queue.
5. Replay Phase 2 withdrawal and Phase 3 stale publication events. Validate account deletion treatment for Phase 4 activity during Phase 5 and record Cairo-day viewing response/conversion and confirmed fraud-report rates for §24 launch gates.

Use isolated local data. Hosted services, origin/edge and provider verification run during deployment rehearsal. Mobile Push follows the mobile phase.

## Implemented contract updates for Phase 5

- Review operations are `GET /v1/admin/moderation/queue`, `GET /v1/admin/properties/:id/publisher-history` and the existing `/v1/admin/properties/:id` review, lock and media routes. Recheck lock contention, role separation and origin revocation.
- The plan catalog uses `GET /v1/admin/plans`, `PUT /v1/admin/plans/:code` for upsert, and `DELETE /v1/admin/plans/:code` for retirement. `PATCH /v1/admin/plan-requests/:id` declines a new request. Assignment actions use `GET /v1/admin/users/:userId/plan-assignments` and `PATCH /v1/admin/users/:userId/plan-assignments/:id`. Recheck two publishers racing for the same user's last slot, the retained activation snapshot, and feature expiry or revocation in search. Offline amounts are written as whole EGP.
- Staff metadata uses `/v1/admin/taxonomy`, `/v1/admin/synonyms`, `/v1/admin/locations/{aliases,merge}`, `/v1/admin/analytics/overview` and `/v1/admin/audit-logs`. Applying synonyms and clearing the eligible cache enqueue `search.synonyms_apply` and `search.cache_invalidate`; those rows become processed after the worker completes the side effect. Confirm aliases and duplicate merges preserve historical references.
- The Admin tools page exposes a read-only Bull Board for commercial expiry and reconciliation at `/v1/admin/tools/bull-board`. Outbox state is reported separately at `/v1/admin/tools/queues`. Repeat denial checks for the board HTML, static assets and JSON API without current step-up.
