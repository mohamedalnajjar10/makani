import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {seedCategories} from './seed-categories.mjs';
import {importEgyptLocations} from './import-locations.mjs';
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
try {
  await migrate(drizzle(pool), {migrationsFolder: './migrations'});
  const client = await pool.connect();
  try {
    await seedCategories(client);
    await importEgyptLocations(client);
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
