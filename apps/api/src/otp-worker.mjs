import {setTimeout as delay} from 'node:timers/promises';
import {createPool} from './database.mjs';
import {
  configuredOtpAdapters, deliverNextOtp, deliverNextSmsFallback, escalateTimedOutWhatsappOtps,
} from './modules/identity/index.mjs';

if (process.env.OTP_DELIVERY_ENABLED !== '1' || process.env.OTP_LOCAL_ENABLED === '1' || !process.env.DATABASE_URL ||
  !/^[a-fA-F0-9]{64}$/.test(process.env.AUTH_SIGNING_KEY ?? '')) {
  throw new Error('OTP worker configuration is incomplete');
}

const adapters = configuredOtpAdapters();
const pool = createPool(process.env.DATABASE_URL);
let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { running = false; });

try {
  while (running) {
    try {
      const processedPrimary = await deliverNextOtp(pool, adapters);
      const escalated = adapters.sms ? await escalateTimedOutWhatsappOtps(pool, {timeoutSeconds: 30}) : 0;
      const processedFallback = adapters.sms ? await deliverNextSmsFallback(pool, adapters.sms) : false;
      if (!processedPrimary && !escalated && !processedFallback) await delay(1000);
    } catch {
      process.stderr.write('OTP outbox database operation failed\n');
      await delay(5000);
    }
  }
} finally {
  await pool.end();
}
