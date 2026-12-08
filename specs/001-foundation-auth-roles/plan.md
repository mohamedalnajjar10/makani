# Implementation plan — Identity and access

1. Expand PostgreSQL with identity, session, OTP, audit, idempotency and outbox persistence. Generate and exercise additive migrations on PostgreSQL 18.
2. Define Zod requests and responses and centralize CASL gates, RFC 9457 translation and log redaction. Use transaction locks for coupled changes, stable lock order for sessions, and DB ownership predicates.
3. Implement Argon2id authentication and provider JWKS verification. Keep access tokens short-lived and store hashes of opaque refresh secrets. Revoke each session family atomically on replay.
4. Commit challenge and delivery intent atomically. Use Valkey for shared rate limits and a private injectable test sender. Require Turnstile for configured public delivery. Keep provider credentials in environment configuration.
5. Generate OpenAPI and Orval artifacts. Use origin-checked server-managed web cookies and Expo secure storage. Prove the user journey locally and test each configured provider separately.
