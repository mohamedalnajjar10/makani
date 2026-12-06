import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PostgreSqlContainer} from '@testcontainers/postgresql';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {seedCategories} from './seed-categories.mjs';
import {importEgyptLocations, normalizeLocation} from './import-locations.mjs';

test('extensions migration supports a fresh database and retry', async () => {
  const container = await new PostgreSqlContainer('postgis/postgis:18-3.6').start();
  const pool = new pg.Pool({connectionString:container.getConnectionUri()});
  try {
    const db = drizzle(pool);
    await migrate(db,{migrationsFolder:'./migrations'});
    await migrate(db,{migrationsFolder:'./migrations'});
    const extensions = await pool.query('SELECT extname FROM pg_extension');
    for (const name of ['postgis','pg_trgm','citext','unaccent']) {
      assert(extensions.rows.some(row => row.extname === name),name);
    }
    const client = await pool.connect();
    try {
      await seedCategories(client);
      const initial = await client.query('SELECT * FROM categories ORDER BY id');
      await seedCategories(client);
      assert.deepEqual((await client.query('SELECT * FROM categories ORDER BY id')).rows, initial.rows);
      assert.equal(initial.rowCount, 11);
      assert.equal((await client.query('SELECT id FROM amenities')).rowCount, 9);
      await importEgyptLocations(client);
      const locations = await client.query('SELECT id, governorate_id, slug FROM cities ORDER BY id');
      assert.equal(locations.rowCount, 396);
      assert.equal((await client.query('SELECT id FROM governorates')).rowCount, 27);
      const aliases = await client.query('SELECT count(*)::int AS total FROM location_aliases');
      await importEgyptLocations(client);
      assert.deepEqual((await client.query('SELECT id, governorate_id, slug FROM cities ORDER BY id')).rows, locations.rows);
      assert.deepEqual((await client.query('SELECT count(*)::int AS total FROM location_aliases')).rows, aliases.rows);
      assert.equal(normalizeLocation('أَلْقَاهِرَة'), 'القاهره');
      const near = await client.query(`
        SELECT slug FROM cities
        WHERE ST_DWithin(center, ST_SetSRID(ST_MakePoint(31.47, 30.03), 4326)::geography, 1000)
      `);
      assert.deepEqual(near.rows, [{slug: 'new-cairo'}]);
      assert.equal((await client.query('SELECT count(*)::int AS total FROM cities WHERE center IS NULL')).rows[0].total, 395);
    } finally {
      client.release();
    }
    const account = await pool.query("INSERT INTO users (email, full_name) VALUES ('phase-one@example.test', 'Phase One') RETURNING id, role, token_version");
    const {id, role, token_version: tokenVersion} = account.rows[0];
    assert.equal(role, 'SEEKER');
    assert.equal(tokenVersion, 0);
    await assert.rejects(pool.query("INSERT INTO users (email, full_name) VALUES ('PHASE-ONE@example.test', 'Duplicate')"), {code: '23505'});
    await assert.rejects(pool.query("UPDATE users SET phone_e164 = 'invalid' WHERE id = $1", [id]), {code: '23514'});
    const session = await pool.query(`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, platform, expires_at)
      VALUES ($1, uuidv7(), 'test-hash-1', 'WEB', now() + interval '30 days') RETURNING family_id
    `, [id]);
    await assert.rejects(pool.query(`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, platform, expires_at)
      VALUES ($1, $2, 'test-hash-2', 'WEB', now() + interval '30 days')
    `, [id, session.rows[0].family_id]), {code: '23505'});
  } finally {
    await pool.end();
    await container.stop();
  }
});
