# 001 — Identity and access

**Scope** Phase 1 of the Makani master plan, sections 8.2, 11.1, 14 and 27. Access and refresh semantics follow ADR 0005.

## User scenarios and acceptance

| ID | Scenario | Acceptance test |
|---|---|---|
| ID-01 | A seeker registers and signs in by email | Exercise registration, duplicate and concurrent registration, invalid credentials, and successful login. Inspect storage for Argon2id hashes and enforce idempotency on registration. |
| ID-02 | A seeker signs in with Google | Reject forged, expired, incorrect issuer and incorrect audience tokens using signed fixtures. Validate identity and account binding. Record live sign-in evidence for Google with its designated application configuration. |
| ID-03 | A session is renewed or revoked | Exercise expiry, logout, logout-all and token version invalidation. Prove two concurrent refreshes cannot both succeed and replay invalidates the family. Verify only hashes of refresh tokens persist. |
| ID-04 | A seeker proves ownership of an Egyptian mobile number | Exercise expiry, five incorrect attempts, one-time consumption, send limits, cross-account ownership, retry and duplicate cases. Receive the local code in a private interactive terminal. Verify challenge and outbox atomicity, the WhatsApp and SMS adapter contracts, and fallback locally. Record live delivery evidence when the message providers are activated. |
| ID-05 | A verified seeker becomes a LISTER | Reject unverified upgrades. Test OWNER, BROKER and DEVELOPER, concurrent repeats and idempotency conflicts. Verify the audit entry and token version transition. |
| ID-06 | Each route enforces policy and preserves privacy | Test each route against the authorization matrix. Expect 404 for another owner's private row. Exercise Valkey throttling and Arabic/English RFC 9457 responses. Inspect responses and logs for leaked credentials, OTPs or full phone numbers. |
| ID-07 | Arabic-first web and mobile expose the identity flow | Drive the website through registration, sign-in, phone verification and upgrade. Test RTL, cookie controls and Origin validation. Exercise initial mobile sign-in with generated client and secure token storage. |

Registration, session mutation, verification and upgrade must be safe to retry. OTP delivery enters the transaction's outbox. Local OTPs appear only in the private terminal view and are isolated from live delivery events. Live provider evidence is tracked individually from local automated evidence.
