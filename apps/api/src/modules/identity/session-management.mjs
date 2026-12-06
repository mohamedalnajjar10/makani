import {BadRequestException, NotFoundException, UnauthorizedException} from '@nestjs/common';
import {sessionCursor, sessionList, sessionId} from '@makani/validation';
import {transact} from './accounts.mjs';
import {Sessions} from './sessions.mjs';

const pageSize = 20;

export class SessionManagement {
  /** @param {import('pg').Pool} pool */
  constructor(pool) {
    this.pool = pool;
    this.sessions = new Sessions(pool);
  }

  /** @param {string} userId @param {unknown} rawCursor */
  async list(userId, rawCursor) {
    const cursor = sessionCursor.safeParse(rawCursor);
    if (!cursor.success) throw new BadRequestException();
    const [createdAt, id] = cursor.data?.split('~') ?? [];
    const {rows} = await this.pool.query(`
      SELECT id, family_id AS "sessionId", platform, created_at AS "createdAt", expires_at AS "expiresAt",
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorAt"
      FROM refresh_tokens
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
        AND ($2::timestamptz IS NULL OR (created_at, id) < ($2::timestamptz, $3::uuid))
      ORDER BY created_at DESC, id DESC LIMIT $4
    `, [userId, createdAt ?? null, id ?? null, pageSize + 1]);
    const items = rows.slice(0, pageSize);
    const last = items.at(-1);
    return sessionList.parse({
      items: items.map(row => ({...row, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString()})),
      nextCursor: rows.length > pageSize && last ? `${last.cursorAt}~${last.id}` : null,
    });
  }

  /** @param {import('pg').QueryResultRow} account @param {unknown} id */
  async revoke(account, id) {
    const parsed = sessionId.safeParse(id);
    if (!parsed.success) throw new NotFoundException();
    await transact(this.pool, async client => {
      await this.lock(client, account);
      const result = await client.query(`
        SELECT id FROM refresh_tokens WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL
      `, [account.id, parsed.data]);
      if (!result.rowCount) throw new NotFoundException();
      await this.sessions.revokeFamily(client, account.id, parsed.data);
      await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.session_revoked', $2)",
        [account.id, parsed.data]);
    });
  }

  /** @param {import('pg').QueryResultRow} account */
  async revokeAll(account) {
    await transact(this.pool, async client => {
      await this.lock(client, account);
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [account.id]);
      await client.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [account.id]);
      await client.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.sessions_revoked', $1::uuid)", [account.id]);
    });
  }

  /** @param {import('pg').PoolClient} client @param {import('pg').QueryResultRow} account */
  async lock(client, account) {
    const result = await client.query(`
      SELECT id FROM users WHERE id = $1 AND token_version = $2 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE
    `, [account.id, account.token_version]);
    if (!result.rowCount) throw new UnauthorizedException();
  }
}
