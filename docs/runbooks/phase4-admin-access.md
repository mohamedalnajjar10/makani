# Phase 4 admin access deployment check

Locally, staff enrollment and challenge use a local authenticator and a distinct test identity per role. Verify recent step-up at the web entry point and privileged API boundary, reuse of a TOTP code, expiry, and session revocation. Run moderation and commercial actions with Moderator and Admin fixtures to confirm their different privileges.

At deployment rehearsal, provision a Cloudflare Access self-hosted application for the Admin hostname. Protect the admin API surface through the same access boundary or an explicitly scoped Access application and audience. Restrict policy to staff IdP groups with MFA and lock origin ingress to the authorized edge or Tunnel. Verify issuer, application audience, signature/JWKS and expiry of the `Cf-Access-Jwt-Assertion` where the application validates it. Retain Makani session, CASL and second-factor checks. [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

Record denied public, wrong-group, missing assertion, wrong audience, expired assertion, direct-origin and Moderator-to-commercial requests. Confirm an allowed staff identity with valid step-up can reach only its intended screens. Verify revoked media is unavailable at origin and the edge within 60 seconds. Keep JWTs, cookies, OTPs and real identifiers out of captured evidence.

Record deployment date, environment, role, expected/actual result and sanitized HTTP status. Hosted Access, edge purge and production mail verification are awaiting deployment configuration.

For the isolated API set `ADMIN_TOTP_REQUIRED=1` and a synthetic 32-byte hexadecimal `ADMIN_TOTP_KEY`. Open the Admin commerce entry page, sign in, enroll the key in an authenticator and verify its six-digit code. The API grants step-up for ten minutes to that session family. Reusing a code and using another session both remain denied. Run `pnpm --filter @makani/api exec node --test admin-factor.test.mjs` against the isolated PostGIS and Valkey services. [TOTP specification](https://www.rfc-editor.org/rfc/rfc6238.html)
