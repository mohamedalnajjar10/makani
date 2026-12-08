import assert from 'node:assert/strict';
import {test} from 'node:test';
import pg from 'pg';
import {Sessions} from './src/modules/identity/index.mjs';

test('refresh rotation serializes concurrent requests and revokes only the replayed family', async () => {
  const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
  const sessions = new Sessions(pool);
  const account = await pool.query("INSERT INTO users (full_name) VALUES ('Session test') RETURNING id");
  const userId = account.rows[0].id;

  async function issue() {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const result = await sessions.issue(client, {userId, platform: 'WEB'});
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  try {
    const original = await issue();
    const unrelated = await issue();
    const stored = await pool.query('SELECT token_hash FROM refresh_tokens WHERE id = $1', [original.id]);
    assert.match(stored.rows[0].token_hash, /^[a-f0-9]{64}$/);
    assert.notEqual(stored.rows[0].token_hash, original.refreshToken);

    const concurrent = await Promise.all(Array.from({length: 2}, () => sessions.refresh(original.refreshToken)));
    const rotated = concurrent.filter(Boolean);
    assert.equal(rotated.length, 1);
    assert.equal(await sessions.refresh(rotated[0]?.session.refreshToken), null);

    const next = await sessions.refresh(unrelated.refreshToken);
    assert(next);
    await sessions.logout(next.session.refreshToken);
    assert.equal(await sessions.refresh(next.session.refreshToken), null);
    const expired = await issue();
    await pool.query("UPDATE refresh_tokens SET expires_at = now() - interval '1 second' WHERE id = $1", [expired.id]);
    assert.equal(await sessions.refresh(expired.refreshToken), null);
  } finally {
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await pool.end();
  }
});
