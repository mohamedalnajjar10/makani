import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PostgreSqlContainer} from '@testcontainers/postgresql';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {seedCategories} from './seed-categories.mjs';
import {importEgyptLocations} from './import-locations.mjs';
import {normalizeLocation} from '@makani/validation';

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
      assert.equal(locations.rowCount, 397);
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
      assert.equal((await client.query('SELECT count(*)::int AS total FROM cities WHERE center IS NULL')).rows[0].total, 396);
      assert.equal((await client.query('SELECT id FROM districts')).rowCount, 4);
      assert.equal((await client.query('SELECT id FROM compounds')).rowCount, 7);
      const district = await client.query(`
        SELECT d.slug FROM districts d JOIN cities c ON c.id = d.city_id
        WHERE c.slug = 'new-cairo' AND ST_DWithin(d.center, c.center, 10000)
      `);
      assert.deepEqual(district.rows, [{slug: 'fifth-settlement'}]);
      await client.query("UPDATE districts SET name_en = 'Curator name', is_active = false WHERE id = 1002");
      await importEgyptLocations(client);
      assert.deepEqual((await client.query('SELECT name_en, is_active FROM districts WHERE id = 1002')).rows,
        [{name_en: 'Curator name', is_active: false}]);
      await assert.rejects(client.query(`
        INSERT INTO compounds (id, city_id, district_id, slug, name_ar, name_en)
        VALUES (9999, 17, 1003, 'invalid-parent', 'اختبار', 'Fixture')
      `), {code: '23503'});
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
