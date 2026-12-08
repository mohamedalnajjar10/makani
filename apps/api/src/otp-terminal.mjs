import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import messages from '@makani/i18n/messages.json' with {type: 'json'};
import {takeNextLocalOtp} from './modules/identity/index.mjs';

const copy = messages[process.env.MAKANI_LOCALE === 'en' ? 'en' : 'ar'];
if (process.env.NODE_ENV === 'production' || process.env.OTP_LOCAL_ENABLED !== '1' ||
    process.env.OTP_DELIVERY_ENABLED === '1' || !process.stdin.isTTY || !process.stdout.isTTY ||
    !/^[a-fA-F0-9]{64}$/.test(process.env.AUTH_SIGNING_KEY ?? '')) {
  throw new Error(copy.otpTerminal.invalidConfig);
}

const configuredUrl = process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev';
const databaseUrl = URL.parse(configuredUrl);
if (!databaseUrl || !['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname)) {
  throw new Error(copy.otpTerminal.localDatabase);
}

const pool = new pg.Pool({connectionString: databaseUrl.href, connectionTimeoutMillis: 3000});
let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { running = false; });

const terminal = process.stdout;
const waiting = `${copy.otpTerminal.waiting}\n${copy.otpTerminal.close}`;
terminal.write(`\x1b[?1049h\x1b[2J\x1b[H${waiting}`);
let visibleUntil = 0;

try {
  while (running) {
    const message = await takeNextLocalOtp(pool);
    if (message && running) {
      visibleUntil = Date.parse(message.expiresAt);
      terminal.write(`\x1b[2J\x1b[H${copy.otpSms.replace('{code}', message.code)}\n${copy.otpTerminal.expires.replace('{time}', message.expiresAt)}\n${copy.otpTerminal.close}`);
    }
    if (visibleUntil && visibleUntil <= Date.now()) {
      visibleUntil = 0;
      terminal.write(`\x1b[2J\x1b[H${waiting}`);
    }
    await delay(500);
  }
} catch {
  process.exitCode = 1;
} finally {
  terminal.write('\x1b[2J\x1b[?1049l');
  await pool.end();
  if (process.exitCode) process.stderr.write(`${copy.otpTerminal.readFailed}\n`);
}
