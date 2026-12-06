import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {configuredOtpSender, deliverNextOtp} from './modules/identity/index.mjs';

if (process.env.OTP_DELIVERY_ENABLED !== '1' || !process.env.DATABASE_URL ||
  !/^[a-fA-F0-9]{64}$/.test(process.env.AUTH_SIGNING_KEY ?? '')) {
  throw new Error('OTP worker configuration is incomplete');
}

const sender = configuredOtpSender();
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL});
let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { running = false; });

try {
  while (running) {
    try {
      if (!await deliverNextOtp(pool, sender)) await delay(1000);
    } catch {
      process.stderr.write('OTP outbox database operation failed\n');
      await delay(5000);
    }
  }
} finally {
  await pool.end();
}
