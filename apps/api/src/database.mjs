import pg from 'pg';
import {resolveDatabaseUrl} from './config.mjs';

/** @param {string} [connectionString] */
export function createPool(connectionString) {
  const pool=new pg.Pool({
    connectionString: resolveDatabaseUrl(connectionString),
    connectionTimeoutMillis:3000,statement_timeout:5000,max:8,allowExitOnIdle:true,
  });
  pool.on('error',()=>process.stderr.write('database.idle_connection_failed\n'));
  return pool;
}

/**
 * @template Result
 * @param {import('pg').Pool} pool
 * @param {(client: import('pg').PoolClient) => Promise<Result>} work
 */
export async function transact(pool, work) {
  const client = await pool.connect();
  let discard=false;
  try {
    await client.query("BEGIN; SET LOCAL statement_timeout = '5000'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard=true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

export const sharedPool=createPool();

/** @template T @param {(db:import('pg').PoolClient)=>Promise<T>} operation */
export function transaction(operation) { return transact(sharedPool,operation); }
