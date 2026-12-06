import pg from 'pg';

export class ReferenceRepository {
  pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});

  /** @param {string} sql @param {(string | number | null)[]} parameters */
  async rows(sql, parameters = []) {
    return (await this.pool.query(sql, parameters)).rows;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
