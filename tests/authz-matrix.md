# API authorization matrix

| Route | Caller | Resource | Policy | Verification |
|---|---|---|---|---|
| `GET /health` | Anonymous | Public service status | CASL permits `read` on `Health`. The route reads zero stored rows. | `apps/api/health.test.mjs` |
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
| `GET /v1/search/properties` | Anonymous | Published properties only (public coordinates) | CASL `read Search` + Valkey IP rate limit (60/min), never returns unpublished listings or `locationExact` | `apps/api/search.test.mjs` |
| `GET /v1/search/facets` | Anonymous | Facet counts over published properties | CASL `read Search` + Valkey IP rate limit (60/min) | `apps/api/search.test.mjs` |
| `GET /v1/search/map-clusters` | Anonymous | Public map clusters & pins (`locationPublic`) | CASL `read Search` + Valkey IP rate limit (60/min), never exposes `locationExact` | `apps/api/search.test.mjs` |
| `GET /v1/search/properties/:refCode` | Anonymous | Live property detail & similar published listings | CASL `read Search`; reads live source (404 for draft/pending/suspended, 410 for archived/expired) | `apps/api/search.test.mjs` |
| `GET /v1/search/sitemap` | Anonymous | Published property slugs and indexable location paths (≥3 listings) | CASL `read Search` | `apps/api/search.test.mjs` |
| `POST /v1/admin/search/reindex` | Admin | Zero-downtime Meilisearch index rebuild | CASL `manage Search` (401 guest, 403 non-admin, 200 admin) | `apps/api/search.test.mjs`, `apps/api/authz-matrix.test.mjs` |
