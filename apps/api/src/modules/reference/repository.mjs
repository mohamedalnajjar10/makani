import pg from 'pg';
import {LRUCache} from 'lru-cache';

export class ReferenceRepository {
  cache = new LRUCache({
    max: 512,
    ttl: 60000,
    fetchMethod: async (/** @type {string} */ cacheKey) => {
      const {sql, parameters} = /** @type {{sql: string, parameters: (string | number | null)[]}} */ (JSON.parse(cacheKey));
      return this.rows(sql, parameters);
    },
  });

  /** @param {string} sql @param {(string | number | null)[]} [parameters] */
  async cachedRows(sql, parameters = []) {
    return (await this.cache.fetch(JSON.stringify({sql, parameters}))) ?? [];
  }

  invalidateCache() {
    this.cache.clear();
  }

  pool = new pg.Pool({connectionTimeoutMillis:3000,max:8,
    statement_timeout: 5000,
    connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  });

  /** @param {string} sql @param {(string | number | null)[]} parameters */
  async rows(sql, parameters = []) {
    return (await this.pool.query(sql, parameters)).rows;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
