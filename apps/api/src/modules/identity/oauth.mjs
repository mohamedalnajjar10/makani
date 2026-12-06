import {randomBytes} from 'node:crypto';
import {ConflictException, ServiceUnavailableException, UnauthorizedException} from '@nestjs/common';
import {createLocalJWKSet, createRemoteJWKSet, jwtVerify} from 'jose';
import {transact} from './accounts.mjs';

const providers = {
  google: {issuer: ['https://accounts.google.com', 'accounts.google.com'],
    keys: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
    audiences: () => process.env.GOOGLE_CLIENT_IDS},
  apple: {issuer: ['https://appleid.apple.com'],
    keys: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
    audiences: () => process.env.APPLE_CLIENT_IDS},
};

/** @typedef {'google' | 'apple'} Provider */

/** @param {Provider} provider */
function clientIds(provider) {
  const ids = providers[provider].audiences()?.split(',').map(value => value.trim()).filter(Boolean);
  if (!ids?.length) throw new ServiceUnavailableException();
  return ids;
}

/** @param {Provider} provider */
function providerKeys(provider) {
  if (process.env.NODE_ENV === 'test' && process.env.OAUTH_TEST_JWKS) {
    return createLocalJWKSet(JSON.parse(process.env.OAUTH_TEST_JWKS));
  }
  return providers[provider].keys;
}

/**
 * @param {Provider} provider
 * @param {string} token
 * @param {string} nonce
 * @param {string[]} audience
 * @param {import('jose').JWTVerifyGetKey} [keys]
 */
export async function verifyProviderToken(provider, token, nonce, audience, keys = providerKeys(provider)) {
  const {payload} = await jwtVerify(token, keys, {
    algorithms: ['RS256'], issuer: providers[provider].issuer, audience,
    requiredClaims: ['iss', 'aud', 'sub', 'iat', 'exp', 'nonce'], maxTokenAge: '10m',
  }).catch(() => { throw new UnauthorizedException(); });
  if (payload.nonce !== nonce || !payload.sub || payload.sub.length > 255) throw new UnauthorizedException();
  if (provider === 'google' && (Array.isArray(payload.aud) || payload.azp !== undefined) &&
    (typeof payload.azp !== 'string' || !audience.includes(payload.azp))) throw new UnauthorizedException();
  return payload;
}

export class OAuth {
  /** @param {import('pg').Pool} pool @param {import('./sessions.mjs').Sessions} sessions @param {import('ioredis').Redis} redis */
  constructor(pool, sessions, redis) {
    this.pool = pool;
    this.sessions = sessions;
    this.redis = redis;
  }

  /** @param {Provider} provider */
  async challenge(provider) {
    clientIds(provider);
    const nonce = randomBytes(32).toString('base64url');
    await this.redis.set(`makani:oauth:${provider}:${nonce}`, '1', 'EX', 600)
      .catch(() => { throw new ServiceUnavailableException(); });
    return {nonce};
  }

  /** @param {Provider} provider @param {import('zod').output<typeof import('@makani/validation').oauthInput>} input */
  async signIn(provider, input) {
    const identity = await verifyProviderToken(provider, input.idToken, input.nonce, clientIds(provider));
    const unused = await this.redis.getdel(`makani:oauth:${provider}:${input.nonce}`)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (!unused) throw new UnauthorizedException();

    const providerName = provider.toUpperCase();
    const email = typeof identity.email === 'string' && identity.email.length <= 254 &&
      (identity.email_verified === true || (provider === 'apple' && identity.email_verified === 'true'))
      ? identity.email : null;
    const displayName = typeof identity.name === 'string' ? identity.name.trim().slice(0, 120) : input.fullName;
    const fullName = displayName || email?.split('@')[0]?.slice(0, 120);
    try {
      return await transact(this.pool, async client => {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`oauth:${providerName}:${identity.sub}`]);
        const {rows: [linked]} = await client.query(`
          SELECT u.id, u.role, u.status, u.phone_verified_at, u.token_version FROM oauth_accounts o
          JOIN users u ON u.id = o.user_id WHERE o.provider = $1 AND o.provider_user_id = $2
          FOR UPDATE OF u
        `, [providerName, identity.sub]);
        let account = linked;
        if (linked && linked.status !== 'ACTIVE') throw new UnauthorizedException();
        if (!linked) {
          if (!fullName) throw new UnauthorizedException();
          const {rows: [created]} = await client.query(`
            INSERT INTO users (email, email_verified_at, full_name) VALUES ($1, CASE WHEN $1::citext IS NULL
              THEN NULL ELSE now() END, $2) RETURNING id, role, phone_verified_at, token_version
          `, [email, fullName]);
          account = created;
          await client.query('INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4)',
            [account.id, providerName, identity.sub, email]);
        }
        const session = await this.sessions.issue(client, {userId: account.id, platform: input.platform});
        await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.oauth_signed_in', $2)",
          [account.id, session.familyId]);
        return {session, account};
      });
    } catch (error) {
      if (/** @type {import('pg').DatabaseError} */ (error).constraint === 'users_active_email_unique') throw new ConflictException();
      throw error;
    }
  }
}
