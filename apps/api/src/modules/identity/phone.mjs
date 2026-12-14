import {createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import {ConflictException, HttpException, NotFoundException, UnauthorizedException} from '@nestjs/common';
import {identityKey, previousIdentityKey} from './access.mjs';
import {transact} from './accounts.mjs';

/** @param {string} id */
function challengeCode(id, key = identityKey()) {
  const bytes = createHmac('sha256', key).update('phone-code:').update(id).digest();
  return String(bytes.readUInt32BE() % 1000000).padStart(6, '0');
}

/** @param {string} id @param {string} code */
function codeDigest(id, code, key = identityKey()) {
  return createHmac('sha256', key).update(`phone-hash:${id}:${code}`).digest();
}

/** @param {string} id @param {string} storedHash */
export function deliverableChallengeCode(id, storedHash) {
  const hash = Buffer.from(storedHash, 'hex');
  for (const key of [identityKey(), previousIdentityKey()]) {
    if (!key) continue;
    const code = challengeCode(id, key);
    if (hash.length === 32 && timingSafeEqual(hash, codeDigest(id, code, key))) return code;
  }
  return null;
}

/** @param {import('pg').PoolClient} client @param {import('pg').QueryResultRow} account */
async function lockAccount(client, account) {
  const {rows: [current]} = await client.query(`
    SELECT id, full_name, role, lister_type, phone_verified_at, token_version FROM users
    WHERE id = $1 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE
  `, [account.id]);
  if (!current || (current.token_version !== account.token_version && current.role !== 'LISTER')) {
    throw new UnauthorizedException();
  }
  return current;
}

export class PhoneVerification {
  /** @param {import('pg').Pool} pool */
  constructor(pool) { this.pool = pool; }

  /** @param {import('pg').QueryResultRow} account @param {string} phone @param {'local' | 'live'} delivery */
  async request(account, phone, delivery) {
    const id = randomUUID();
    return transact(this.pool, async client => {
      const current = await lockAccount(client, account);
      if (current.token_version !== account.token_version) throw new UnauthorizedException();
      const {rowCount: phoneTaken} = await client.query(`
        SELECT 1 FROM users
        WHERE phone_e164 = $1 AND id <> $2 AND status = 'ACTIVE' AND deleted_at IS NULL
      `, [phone, account.id]);
      if (phoneTaken) throw new ConflictException();
      const {rows: [usage]} = await client.query(`
        SELECT count(DISTINCT phone_e164)::int AS other_phones FROM otp_challenges
        WHERE user_id = $1 AND created_at > now() - interval '1 day' AND phone_e164 <> $2
      `, [account.id, phone]);
      if (usage.other_phones >= 3) throw new HttpException('', 429);
      await client.query(`
        UPDATE otp_challenges SET consumed_at = now()
        WHERE user_id = $1 AND purpose = 'VERIFY_PHONE' AND consumed_at IS NULL
      `, [account.id]);
      const result = await client.query(`
        INSERT INTO otp_challenges (id, user_id, phone_e164, purpose, channel, code_hash, expires_at)
        VALUES ($1, $2, $3, 'VERIFY_PHONE', 'WHATSAPP', $4, now() + interval '5 minutes') RETURNING expires_at
      `, [id, account.id, phone, codeDigest(id, challengeCode(id)).toString('hex')]);
      await client.query('INSERT INTO otp_deliveries (challenge_id) VALUES ($1)', [id]);
      const event = delivery === 'local' ? 'identity.otp_local_requested' : 'identity.otp_live_requested';
      await client.query("INSERT INTO outbox_events (event, aggregate_id, payload) VALUES ($1, $2, '{}'::jsonb)", [event, id]);
      return {challengeId: id, expiresAt: result.rows[0].expires_at.toISOString()};
    });
  }

  /** @param {import('pg').QueryResultRow} account @param {string} id @param {string} code */
  async verify(account, id, code) {
    try {
      const result = await transact(this.pool, async client => {
        const current = await lockAccount(client, account);
        if (current.token_version !== account.token_version) throw new UnauthorizedException();
        const {rows: [challenge]} = await client.query(`
          SELECT phone_e164, code_hash, attempts, consumed_at, expires_at <= now() AS expired
          FROM otp_challenges WHERE id = $1 AND user_id = $2 AND purpose = 'VERIFY_PHONE' FOR UPDATE
        `, [id, account.id]);
        if (!challenge) throw new NotFoundException();
        if (challenge.consumed_at || challenge.expired || challenge.attempts >= 5) return null;
        const expected = deliverableChallengeCode(id, challenge.code_hash);
        if (!expected || !timingSafeEqual(Buffer.from(expected), Buffer.from(code))) {
          await client.query('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1', [id]);
          return null;
        }
        await client.query('UPDATE otp_challenges SET consumed_at = now() WHERE id = $1', [id]);
        const {rows: [updated]} = await client.query(`
          UPDATE users SET phone_e164 = $1, phone_verified_at = now(), updated_at = now()
          WHERE id = $2 RETURNING id, full_name, role, phone_verified_at
        `, [challenge.phone_e164, account.id]);
        await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.phone_verified', $1::uuid)", [account.id]);
        return updated;
      });
      if (!result) throw new UnauthorizedException();
      return result;
    } catch (error) {
      if (/** @type {import('pg').DatabaseError} */ (error).constraint === 'users_active_phone_unique') {
        throw new ConflictException();
      }
      throw error;
    }
  }

  /**
   * @param {import('pg').QueryResultRow} account
   * @param {'OWNER' | 'BROKER' | 'DEVELOPER'} type
   * @param {string} [idempotency]
   * @param {Uint8Array} [signingKey]
   */
  async upgrade(account, type, idempotency, signingKey) {
    const keyHash = idempotency && signingKey
      ? createHmac('sha256', signingKey).update(`${account.id}:${idempotency}`).digest('hex') : null;
    const requestHash = idempotency && signingKey
      ? createHmac('sha256', signingKey).update(JSON.stringify({listerType: type})).digest('hex') : null;
    return transact(this.pool, async client => {
      const current = await lockAccount(client, account);
      if (keyHash && requestHash) {
        await client.query("DELETE FROM idempotency_records WHERE scope = 'upgrade-to-lister' AND key_hash = $1 AND expires_at <= now()", [keyHash]);
        const {rows: [previous]} = await client.query(`
          SELECT request_hash FROM idempotency_records WHERE scope = 'upgrade-to-lister' AND key_hash = $1
        `, [keyHash]);
        if (previous) {
          if (previous.request_hash !== requestHash) throw new ConflictException({code: 'IDEMPOTENCY_CONFLICT'});
          return current;
        }
      }
      if (!current.phone_verified_at) throw new ConflictException({code: 'PHONE_NOT_VERIFIED'});
      if (current.role === 'LISTER' && current.lister_type === type) {
        if (keyHash && requestHash) {
          await client.query(`
            INSERT INTO idempotency_records (scope, key_hash, request_hash, resource_id, expires_at)
            VALUES ('upgrade-to-lister', $1, $2, $3, now() + interval '24 hours') ON CONFLICT DO NOTHING
          `, [keyHash, requestHash, account.id]);
        }
        return current;
      }
      if (current.role !== 'SEEKER') throw new ConflictException();
      const {rows: [upgraded]} = await client.query(`
        UPDATE users SET role = 'LISTER', lister_type = $1, token_version = token_version + 1, updated_at = now()
        WHERE id = $2 RETURNING id, full_name, role, phone_verified_at
      `, [type, account.id]);
      await client.query('INSERT INTO lister_profiles (user_id, display_name) VALUES ($1, $2)', [account.id, current.full_name]);
      await client.query("INSERT INTO lister_upgrade_requests (user_id, lister_type, status) VALUES ($1, $2, 'APPROVED')", [account.id, type]);
      if (keyHash && requestHash) {
        await client.query(`
          INSERT INTO idempotency_records (scope, key_hash, request_hash, resource_id, expires_at)
          VALUES ('upgrade-to-lister', $1, $2, $3, now() + interval '24 hours')
        `, [keyHash, requestHash, account.id]);
      }
      await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.lister_upgraded', $1::uuid)", [account.id]);
      return upgraded;
    });
  }
}
