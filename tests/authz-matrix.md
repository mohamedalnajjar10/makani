# API authorization matrix

| Route | Caller | Resource | Policy | Verification |
|---|---|---|---|---|
| `GET /health` | Anonymous | Public service status | CASL permits `read` on `Health`. The route reads zero stored rows. | `apps/api/health.test.mjs` |
| `GET /health/ready` | Anonymous | Readiness status | CASL permits `read` on `Health`; returns only aggregate status. | `apps/api/authz-matrix.test.mjs` |
| `GET /v1/categories` | Anonymous | Active categories | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/categories/:slug/attributes-schema` | Anonymous | Active category schema | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/amenities` | Anonymous | Public amenities | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/governorates` | Anonymous | Active governorates | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/governorates/:slug/cities` | Anonymous | Cities in active governorate | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/cities/:id/districts` | Anonymous | Districts in active city | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/cities/:id/compounds` | Anonymous | Compounds in active city | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/resolve` | Anonymous | Active location path | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/autocomplete` | Anonymous | Matching active locations | CASL `read Location` | `apps/api/reference.test.mjs` |
| `POST /v1/auth/register` | Anonymous | Registration | CASL register Session and idempotency transaction | `apps/api/email-auth.test.mjs` |
| `POST /v1/auth/login` | Anonymous | Own credentials | CASL login Session and password verification | `apps/api/email-auth.test.mjs` |
| `POST /v1/auth/refresh` | Holder of refresh token | Bound session | CASL refresh Session and owned hashed token | `apps/api/email-auth.test.mjs` |
| `POST /v1/auth/logout` | Holder of refresh token | Bound session family | CASL logout Session and owned hashed token | `apps/api/email-auth.test.mjs` |
| `GET /v1/me` | Authenticated | Own account | CASL read User constrained by account id | `apps/api/email-auth.test.mjs` |
| `PATCH /v1/me` | Authenticated | Own display name | CASL update own User, strict body and active account predicate | `apps/api/email-auth.test.mjs` |
| `POST /v1/auth/otp/request` | Authenticated | Own phone challenge | CASL update User and active owned account lock | `apps/api/phone-flow.test.mjs` |
| `POST /v1/auth/otp/verify` | Authenticated | Own phone challenge | CASL update User and owned challenge predicate | `apps/api/phone-flow.test.mjs` |
| `POST /v1/me/upgrade-to-lister` | Phone-verified account | Own profile | CASL update User, active owned account lock, and `Idempotency-Key` conflict check | `apps/api/phone-flow.test.mjs`, `apps/api/authz-matrix.test.mjs` |
| `POST /v1/auth/oauth/challenge` | Anonymous | Short-lived nonce | CASL login Session and Valkey nonce expiry | `apps/api/oauth.test.mjs` (live provider pending) |
| `POST /v1/auth/oauth/google` | Google identity holder | Bound provider account | CASL login Session, provider subject, claims and single-use nonce | `apps/api/oauth.test.mjs` |
| `GET /v1/me/sessions` | Authenticated | Active owned sessions | CASL own User and user-scoped keyset query | `apps/api/email-auth.test.mjs`, `apps/api/authz-matrix.test.mjs` |
| `DELETE /v1/me/sessions/:id` | Authenticated | Owned session family | CASL own User and user-scoped family update, foreign family returns 404 | `apps/api/email-auth.test.mjs`, `apps/api/authz-matrix.test.mjs` |
| `POST /v1/auth/logout-all` | Authenticated | All owned sessions | CASL own User and atomic owned-session revocation | `apps/api/email-auth.test.mjs`, `apps/api/authz-matrix.test.mjs` |
| `POST /v1/webhooks/whatsapp` | Meta Cloud API webhook | OTP delivery status | CASL `update OtpDelivery` and HMAC-SHA256 `X-Hub-Signature-256` verification | `apps/api/otp-fallback.test.mjs` |
| `GET /v1/webhooks/whatsapp` | Meta Cloud API setup | Webhook subscription challenge | CASL `verify WhatsappWebhook`, shared verification token, and no database access | `apps/api/otp-providers.test.mjs` |
| `PUT /v1/admin/locations/:kind/:id` | Admin | Public location catalog | CASL `manage Location` (401 guest, 403 non-admin) with locked admin actor and geographic parent constraints | `apps/api/reference-admin.test.mjs`, `apps/api/authz-matrix.test.mjs` |
| `POST /v1/me/properties` | Verified lister | New owned listing | CASL create Property; owner obtained from session | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/me/properties` | Verified lister | Owned listings | CASL update Property; owner-scoped cursor and counts | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/me/properties/:id` | Verified lister | Owned listing | CASL Property ownership; foreign IDs return 404 | `apps/api/property-lifecycle.test.mjs` |
| `PATCH /v1/me/properties/:id` | Verified lister | Owned editable revision | CASL Property ownership; row lock and version | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/me/properties/:id/actions` | Verified lister | Owned listing | CASL Property ownership; row lock, version and transition rules | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/me/properties/:id/photos` | Verified lister | Owned editable revision | CASL Property ownership; intent bound to current revision | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/me/properties/:id/photos/:mediaId/complete` | Verified lister | Owned asset | CASL Property ownership; verify media owner and listing under row lock | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/media/:mediaId/private-url` | Owner or reviewer | Ready preview | Owner of the photo or authorized reviewer for its submitted revision; foreign requests return 404 | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/admin/properties/:id` | Moderator or admin | Submitted revision | CASL review Property; active submission only | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/admin/properties/:id/revisions/:revisionId/lock` | Moderator or admin | Submitted revision | CASL review Property; current revision and version, exclusive expiring lock | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/admin/properties/:id/review` | Moderator or admin | Submitted revision | CASL review Property; matching reviewer lock, property version and revision | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/admin/properties/:id/visibility` | Moderator or admin | Published or suspended listing | CASL review Property; version and row lock, audited reason | `apps/api/property-lifecycle.test.mjs` |
| `POST /v1/admin/properties/:id/photos/revoke` | Moderator or admin | Photo attached to this property | CASL review Property; version, row lock, and lookup scoped to property, with audited reason | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/public/properties/:ref` | Anonymous | Eligible approved projection or safe availability status | CASL read PublicProperty; 410 carries status only for previously approved listings. Drafts and suspended listings return 404. | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/public/property-media/:id/:size` | Anonymous | Eligible ready variant | CASL read PublicProperty; ready photo attached to eligible live revision | `apps/api/property-lifecycle.test.mjs` |
| `GET /v1/search/properties` | Anonymous | Published properties only (public coordinates) | CASL `read Search` + Valkey IP rate limit (60/min), never returns unpublished listings or `locationExact` | `apps/api/search.test.mjs` |
| `GET /v1/search/facets` | Anonymous | Facet counts over published properties | CASL `read Search` + Valkey IP rate limit (60/min) | `apps/api/search.test.mjs` |
| `GET /v1/search/map-clusters` | Anonymous | Public map clusters & pins (`locationPublic`) | CASL `read Search` + Valkey IP rate limit (60/min), never exposes `locationExact` | `apps/api/search.test.mjs` |
| `GET /v1/search/properties/:refCode` | Anonymous | Live property detail & similar published listings | CASL `read Search`; reads live source (404 for draft/pending/suspended, 410 for archived/expired) | `apps/api/search.test.mjs` |
| `GET /v1/search/sitemap` | Anonymous | Published property slugs and indexable location paths (≥3 listings) | CASL `read Search` | `apps/api/search.test.mjs` |
| `POST /v1/admin/search/reindex` | Admin | Zero-downtime Meilisearch index rebuild | CASL `manage Search` (401 guest, 403 non-admin, 200 admin) | `apps/api/search.test.mjs`, `apps/api/authz-matrix.test.mjs` |

### Favorites

| Endpoint | Guest | Active SEEKER / LISTER / MODERATOR / ADMIN | Inactive |
| --- | --- | --- | --- |
| `GET /v1/me/favorites` | 401 | 200, own rows | 401 |
| `GET /v1/me/favorites/:propertyId` | 401 | 200, own state | 401 |
| `PUT /v1/me/favorites/:propertyId` | 401 | 200 for a visible property, otherwise 404 | 401 |
| `DELETE /v1/me/favorites/:propertyId` | 401 | 200, only removes own favorite | 401 |

### Saved searches

| Endpoint | Guest or inactive | Active account |
| --- | --- | --- |
| `GET /v1/me/saved-searches` | 401 | 200, own searches |
| `POST /v1/me/saved-searches` | 401 | 201, own search, scoped idempotency key |
| `GET /v1/me/saved-searches/:id` | 401 | 200 own, 404 foreign |
| `PATCH /v1/me/saved-searches/:id` | 401 | 200 own, 404 foreign |
| `DELETE /v1/me/saved-searches/:id` | 401 | 200 own, 404 foreign |

### Contact reveal

| Endpoint | Guest / inactive | Active account |
| --- | --- | --- |
| `POST /v1/properties/:id/contact-reveal` | 401 | 200 for public listings with an eligible contact, 404 otherwise, 429 over daily quota |

### Viewing appointments

| Endpoint | Guest / inactive | Authenticated active |
| --- | --- | --- |
| `POST /v1/properties/:id/viewing-requests` | 401 | 201 for a public listing owned by another account |
| `GET /v1/me/viewing-requests` | 401 | 200, own seeker-side requests |
| `GET /v1/my/viewing-requests` | 401 | 200 for a lister, own incoming requests; 403 for other roles |
| `GET /v1/viewing-requests/:id` | 401 | Participant only, 404 foreign |
| `POST /v1/viewing-requests/:id/propose-slots` | 401 | Participant on eligible round; 404 foreign |
| `POST /v1/viewing-requests/:id/confirm` | 401 | Recipient of current proposal; 404 foreign |
| `POST /v1/viewing-requests/:id/cancel` | 401 | Participant only; 404 foreign |
| `POST /v1/viewing-requests/:id/decline` | 401 | Recipient of current proposal; 404 foreign |

### Commerce and consultation

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/plans` | Public catalog |
| `POST /v1/plan-requests` | LISTER, private and owner scoped when a property is attached |
| `GET /v1/me/plan-requests` | LISTER, own requests |
| `GET /v1/me/entitlements` | LISTER, own balances |
| `GET /v1/admin/plan-requests` | ADMIN queue |
| `POST /v1/admin/users/:userId/plan-assignments` | ADMIN, selected request must match the selected lister |
| `GET /v1/compounds/:slug` | Public for active reference entries |
| `POST /v1/compounds/:id/leads` | Public, bounded and idempotent |
| `GET /v1/admin/compound-leads` | ADMIN |
| `PATCH /v1/admin/compound-leads/:id` | ADMIN |

### Staff TOTP

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/admin/2fa/status` | ADMIN or MODERATOR, own session |
| `POST /v1/admin/2fa/enroll` | ADMIN or MODERATOR, own account, unverified enrollment only |
| `POST /v1/admin/2fa/challenge` | ADMIN or MODERATOR, own session; single use per time step |

### Reports and lead events

| Endpoint | Permissions |
| --- | --- |
| `POST /v1/properties/:id/reports` | Active account, eligible listing or its public photo |
| `GET /v1/admin/reports` | MODERATOR and ADMIN |
| `PATCH /v1/admin/reports/:id` | MODERATOR and ADMIN for moderation; ADMIN only for account ban |
| `POST /v1/properties/:id/lead-events` | Active account; previous reveal required for call and WhatsApp |
| `GET /v1/my/lead-events` | Own listing aggregate |
| `GET /v1/my/properties/:id/stats` | Owner scoped, 404 foreign |

### Sponsored slots

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/sponsored-slots` | Public, active slots matching target filters |
| `POST /v1/sponsored-slots/:id/impression` | Public, active slot, throttled and replay-safe |
| `POST /v1/sponsored-slots/:id/click` | Public, active slot, throttled and replay-safe |
| `GET /v1/admin/sponsored-slots` | ADMIN |
| `PUT /v1/admin/sponsored-slots/:id` | ADMIN |
| `DELETE /v1/admin/sponsored-slots/:id` | ADMIN soft disable |

### Staff overview

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/admin/moderation/queue` | MODERATOR or ADMIN with step-up |
| `GET /v1/admin/properties/:id/publisher-history` | MODERATOR or ADMIN with step-up; selected property has a submitted revision |
| `GET /v1/admin/analytics/overview` | ADMIN with step-up |
| `GET /v1/admin/audit-logs` | ADMIN with step-up |

### Staff users

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/admin/users` | ADMIN with step-up |
| `PATCH /v1/admin/users/:id` | ADMIN with step-up, manages other accounts below ADMIN |
| `GET /v1/admin/users/:id/sessions` | ADMIN with step-up |
| `DELETE /v1/admin/users/:id/sessions/:sessionId` | ADMIN with step-up, target belongs to the selected non-admin account |

### Plan management

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/admin/plans` | ADMIN with step-up |
| `PUT /v1/admin/plans/:code` | ADMIN with step-up |
| `DELETE /v1/admin/plans/:code` | ADMIN with step-up; retire catalog item and preserve history |
| `PATCH /v1/admin/plan-requests/:id` | ADMIN with step-up; decline a queued request |
| `GET /v1/admin/users/:userId/plan-assignments` | ADMIN with step-up, selected lister |
| `PATCH /v1/admin/users/:userId/plan-assignments/:id` | ADMIN with step-up, assignment belongs to selected lister |
| `POST /v1/my/properties/:id/feature` | LISTER, own published listing and eligible balance |

### Taxonomy, synonyms and operations

| Endpoint | Permissions |
| --- | --- |
| `GET /v1/admin/taxonomy` | ADMIN with step-up |
| `PUT /v1/admin/taxonomy/:kind/:id` | ADMIN with step-up |
| `GET /v1/admin/synonyms` | ADMIN with step-up |
| `PUT /v1/admin/synonyms/:term` | ADMIN with step-up |
| `DELETE /v1/admin/synonyms/:term` | ADMIN with step-up |
| `POST /v1/admin/synonyms/apply` | ADMIN with step-up; queues the search update |
| `POST /v1/admin/tools/search-cache` | ADMIN with step-up; queues cache invalidation |
| `GET /v1/admin/tools/queues` | ADMIN with step-up |
| `GET /v1/admin/tools/bull-board` and its assets and API | ADMIN with step-up; read-only |

| `POST /v1/admin/locations/aliases` | ADMIN with step-up |
| `POST /v1/admin/locations/merge` | ADMIN with step-up; same-parent leaf locations without dependent records |
| `DELETE /v1/me` | Authenticated active account, self only |
