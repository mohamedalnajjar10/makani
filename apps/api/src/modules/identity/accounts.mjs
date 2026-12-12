import {createHmac, randomBytes} from 'node:crypto';
import {ConflictException, UnauthorizedException} from '@nestjs/common';
import {hash, verify} from '@node-rs/argon2';

const fields = 'id, full_name, role, phone_verified_at, token_version';
const active = "status = 'ACTIVE' AND deleted_at IS NULL";
const argonOptions = {memoryCost: 19456, timeCost: 2, parallelism: 1};
const dummyPassword = randomBytes(32);

/**
 * @template Result
 * @param {import('pg').Pool} pool
 * @param {(client: import('pg').PoolClient) => Promise<Result>} work
 */
export async function transact(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export class Accounts {
  /** @param {import('pg').Pool} pool @param {import('./sessions.mjs').Sessions} sessions */
  constructor(pool, sessions) {
    this.pool = pool;
    this.sessions = sessions;
  }

  /** @param {{id: string, token_version: number}} owner @param {string} fullName */
  async updateProfile(owner, fullName) {
    const {rows: [updated]} = await this.pool.query(`
      UPDATE users SET full_name = $3, updated_at = now()
      WHERE id = $1 AND token_version = $2 AND ${active}
      RETURNING ${fields}
    `, [owner.id, owner.token_version, fullName]);
    if (!updated) throw new UnauthorizedException();
    return updated;
  }

  /**
   * @param {import('zod').output<typeof import('@makani/validation').registrationInput>} input
   * @param {string} key
   * @param {Uint8Array} signingKey
   */
  async register(input, key, signingKey) {
    const keyHash = createHmac('sha256', signingKey).update(key).digest('hex');
    const requestHash = createHmac('sha256', signingKey).update(JSON.stringify(input)).digest('hex');
    const passwordHash = await hash(input.password, argonOptions);
    try {
      return await transact(this.pool, async client => {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`register:${keyHash}`]);
        await client.query("DELETE FROM idempotency_records WHERE scope = 'register' AND key_hash = $1 AND expires_at <= now()", [keyHash]);
        const {rows: [previous]} = await client.query(`
          SELECT resource_id, request_hash FROM idempotency_records
          WHERE scope = 'register' AND key_hash = $1
        `, [keyHash]);
        if (previous) {
          if (previous.request_hash !== requestHash) throw new ConflictException();
          const {rows: [account]} = await client.query(`SELECT ${fields} FROM users WHERE id = $1 AND ${active}`, [previous.resource_id]);
          if (!account) throw new ConflictException();
          return account;
        }
        const {rows: [account]} = await client.query(`
          INSERT INTO users (email, password_hash, full_name)
          VALUES ($1, $2, $3) RETURNING ${fields}
        `, [input.email, passwordHash, input.fullName]);
        await client.query(`
          INSERT INTO idempotency_records (scope, key_hash, request_hash, resource_id, expires_at)
          VALUES ('register', $1, $2, $3, now() + interval '24 hours')
        `, [keyHash, requestHash, account.id]);
        await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.registered', $1::uuid)", [account.id]);
        return account;
      });
    } catch (error) {
      if (/** @type {import('pg').DatabaseError} */ (error).constraint === 'users_active_email_unique') {
        throw new ConflictException();
      }
      throw error;
    }
  }

  /** @param {import('zod').output<typeof import('@makani/validation').loginInput>} input */
  async login(input) {
    const {rows: [candidate]} = await this.pool.query(`
      SELECT id, password_hash FROM users WHERE email = $1 AND ${active}
    `, [input.email]);
    if (!candidate?.password_hash) {
      await hash(dummyPassword, argonOptions);
      throw new UnauthorizedException();
    }
    if (!await verify(candidate.password_hash, input.password)) throw new UnauthorizedException();

    return transact(this.pool, async client => {
      const {rows: [account]} = await client.query(`
        SELECT ${fields} FROM users WHERE id = $1 AND password_hash = $2 AND ${active} FOR UPDATE
      `, [candidate.id, candidate.password_hash]);
      if (!account) throw new UnauthorizedException();
      const session = await this.sessions.issue(client, {userId: account.id, platform: input.platform});
      await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.signed_in', $2)", [account.id, session.familyId]);
      return {session, account};
    });
  }
}
