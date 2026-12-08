import {createHash, randomBytes} from 'node:crypto';

/** @param {string} secret */
function digest(secret) {
  return createHash('sha256').update(secret).digest('hex');
}

export class Sessions {
  /** @param {import('pg').Pool} pool */
  constructor(pool) { this.pool = pool; }

  /**
   * The caller checks the user and holds the user row lock before issuing.
   * @param {import('pg').PoolClient} client
   * @param {{userId: string, platform: 'WEB' | 'IOS' | 'ANDROID', familyId?: string}} options
   */
  async issue(client, {userId, platform, familyId}) {
    const secret = randomBytes(32).toString('base64url');
    const result = await client.query(`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, platform, expires_at)
      VALUES ($1, COALESCE($2, uuidv7()), $3, $4, now() + interval '30 days')
      RETURNING id, family_id AS "familyId", expires_at AS "expiresAt"
    `, [userId, familyId, digest(secret), platform]);
    return {...result.rows[0], refreshToken: secret};
  }

  /** @param {string} secret */
  async refresh(secret) {
    return this.mutate(secret, async (client, token, account) => {
      if (token.replaced_by) {
        await this.revokeFamily(client, account.id, token.family_id);
        return null;
      }
      if (token.revoked_at || token.expired) return null;

      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [token.id]);
      const session = await this.issue(client, {userId: account.id, platform: token.platform, familyId: token.family_id});
      await client.query('UPDATE refresh_tokens SET replaced_by = $1 WHERE id = $2', [session.id, token.id]);
      return {session, account};
    });
  }

  /** @param {string} secret */
  async logout(secret) {
    await this.mutate(secret, async (client, token, account) => {
      await this.revokeFamily(client, account.id, token.family_id);
    });
  }

  /**
   * @template Result
   * @param {string} secret
   * @param {(client: import('pg').PoolClient, token: import('pg').QueryResultRow, account: import('pg').QueryResultRow) => Promise<Result>} work
   */
  async mutate(secret, work) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
    const tokenHash = digest(secret);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const {rows: [account]} = await client.query(`
        SELECT u.id, u.role, u.token_version, u.phone_verified_at
        FROM refresh_tokens t JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = $1 AND u.status = 'ACTIVE' AND u.deleted_at IS NULL FOR UPDATE OF u
      `, [tokenHash]);
      if (!account) {
        await client.query('COMMIT');
        return null;
      }
      // Read after taking the account lock so concurrent requests see committed rotation.
      const {rows: [token]} = await client.query(`
        SELECT *, expires_at <= statement_timestamp() AS expired FROM refresh_tokens
        WHERE token_hash = $1 AND user_id = $2
      `, [tokenHash, account.id]);
      const result = token ? await work(client, token, account) : null;
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * @param {import('pg').PoolClient} client
   * @param {string} userId
   * @param {string} familyId
   */
  async revokeFamily(client, userId, familyId) {
    await client.query(`
      UPDATE refresh_tokens SET revoked_at = now()
      WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL
    `, [userId, familyId]);
  }
}
