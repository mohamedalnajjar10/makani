import pg from 'pg';
import {deliverNextOtp} from '../src/modules/identity/index.mjs';

if (!process.send || !process.env.MAKANI_BROWSER_TEST_KEY) throw new Error('Browser fixture requires a private test channel');
process.env.AUTH_SIGNING_KEY = process.env.MAKANI_BROWSER_TEST_KEY;
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
  'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
const challengeId = process.argv[2];
if (!challengeId) throw new Error('Missing browser challenge');

try {
  let code;
  await deliverNextOtp(pool, {async send(message) { code = message.code; }}, challengeId);
  if (!code) throw new Error('Browser challenge did not produce a code');
  process.send({code});
} finally {
  await pool.end();
  process.disconnect?.();
}
