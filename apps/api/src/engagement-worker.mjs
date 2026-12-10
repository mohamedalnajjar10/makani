import {setTimeout as delay} from 'node:timers/promises';
import {propertyPool} from './modules/properties/index.mjs';
import {consumePublication, deliverSavedSearchMail, mailpitTransport} from './modules/engagement/index.mjs';

const origin = process.env.MAKANI_WEB_ORIGIN || 'http://127.0.0.1:4300';
const transport = mailpitTransport(process.env.MAILPIT_URL || 'http://127.0.0.1:38025');
const once = process.argv.includes('--once');
let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { running = false; });
try {
  do {
    try {
      let count = 0;
      while (running && count < 100 && await consumePublication()) count++;
      let sends = 0;
      while (running && sends < 100 && await deliverSavedSearchMail(transport, {origin})) sends++;
      if (!once && count < 100 && sends < 100) await delay(1000);
      if (once && running && (count === 100 || sends === 100)) continue;
      if (once) break;
    } catch (error) {
      if (once) throw error;
      process.stderr.write('Saved-search worker operation failed; retrying\n');
      await delay(5000);
    }
  } while (running);
} finally {
  await propertyPool.end();
}
