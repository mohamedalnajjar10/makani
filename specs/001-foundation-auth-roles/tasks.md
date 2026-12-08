# Tasks — Identity and access

- [x] T101 | ID-01–06 | Add and verify identity persistence and additive migrations (`0003_identity.sql`, `0004_otp_delivery_tracking.sql`) in packages/database.
- [x] T102 | ID-06 | Add centralized CASL `AbilityFactory`, automated `authz-matrix.test.mjs`, global RFC 9457 localized problems (`code` + AR/EN), Pino log redaction (`privacy-redaction.test.mjs`) and Valkey limits (phone/account/prefix/trusted-proxy IP + outage fail-closed) in apps/api.
- [x] T103 | ID-01–03 | Add request schemas and exercise registration, login, Google provider token + HTTP nonce/linking verification, access-token expiry/revocation/token_version, and concurrent session rotation in apps/api.
- [x] T104 | ID-04 | Add and test transactional OTP intent, post-acceptance WhatsApp failure & 30s timeout SMS fallback via Outbox (at-most-once under duplicates/overlap/expiry), verified webhook handler, Turnstile enforcement, limits, local terminal delivery, and WhatsApp and SMS adapters in apps/api. Live tests follow provider activation.
- [x] T105 | ID-05–06 | Exercise the verified LISTER upgrade (OWNER/BROKER/DEVELOPER), `Idempotency-Key` conflict protection, concurrent refresh+upgrade serialization, ownership (404) and atomic audit changes in apps/api.
- [x] T106 | ID-07 | Generate the client and exercise localized Arabic RTL web flows (email, local OTP, upgrade, Google OAuth UI) and Android API 35 Expo Go flows (governorates, sign-in, SecureStore resume, sign-out) on Node 26.14.0 in apps/web and apps/mobile.
- [x] T107 | ID-02, ID-04 | Record Google live sign-in on localhost and complete local phone verification through the terminal delivery path. Verify WhatsApp and SMS adapter contracts and fallback locally. Live message delivery is scheduled after provider subscription. See `docs/runbooks/phase-1.md`.
- [x] T108 | ID-01–07 | Record per-criterion tests, scope decisions, CI and release/rollback steps in `docs/runbooks/phase-1.md`.
