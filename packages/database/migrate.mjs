import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {applyConcurrentMigrations} from './concurrent.mjs';
import {seedCategories} from './seed-categories.mjs';
import {importEgyptLocations} from './import-locations.mjs';

const connectionString = process.env.DATABASE_URL
  || (process.env.NODE_ENV === 'production' ? '' : 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev');
if (!connectionString) {
  throw new Error('DATABASE_URL is required in production');
}

const pool = new pg.Pool({connectionString, connectionTimeoutMillis: 5000});
pool.on('error', () => {
  process.stderr.write('database.migrate.idle_connection_failed\n');
});

const lockClient = await pool.connect();
try {
  // Serialize concurrent deploy replicas applying migrations and reference seeds.
  await lockClient.query("SELECT pg_advisory_lock(hashtextextended('makani:db:migrate', 0))");
  try {
    await migrate(drizzle(pool), {migrationsFolder: './migrations'});
    await applyConcurrentMigrations(pool);
    const client = await pool.connect();
    try {
      await seedCategories(client);
      await importEgyptLocations(client);
    } finally {
      client.release();
    }
  } finally {
    await lockClient.query("SELECT pg_advisory_unlock(hashtextextended('makani:db:migrate', 0))").catch(() => {});
  }
} finally {
  lockClient.release();
  await pool.end();
}
