import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
try { await migrate(drizzle(pool), {migrationsFolder: './migrations'}); } finally { await pool.end(); }
