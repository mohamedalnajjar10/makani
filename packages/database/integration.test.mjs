import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PostgreSqlContainer} from '@testcontainers/postgresql';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';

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
  } finally {
    await pool.end();
    await container.stop();
  }
});
