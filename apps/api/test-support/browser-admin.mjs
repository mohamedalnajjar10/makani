import pg from 'pg';
import {z} from 'zod';

if (!process.env.MAKANI_BROWSER_TEST_KEY) throw new Error('Expected a browser fixture configuration');
const [action, account, district] = process.argv.slice(2);
const id = z.uuid().parse(account);
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
  'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
try {
  if (action === 'grant') {
    const result = await pool.query(`
      UPDATE users SET role = 'ADMIN', token_version = token_version + 1
      WHERE id = $1 AND email LIKE 'browser-admin-%@example.test'
    `, [id]);
    if (result.rowCount !== 1) throw new Error('Browser fixture account not found');
  } else if (action === 'cleanup') {
    const locationId = z.coerce.number().int().min(1000000000).max(2000000000).parse(district);
    await pool.query("DELETE FROM districts WHERE id = $1 AND slug = 'browser-district-' || $1::text", [locationId]);
    await pool.query("DELETE FROM users WHERE id = $1 AND email LIKE 'browser-admin-%@example.test'", [id]);
  } else {
    throw new Error('Invalid browser fixture operation');
  }
} finally {
  await pool.end();
}
