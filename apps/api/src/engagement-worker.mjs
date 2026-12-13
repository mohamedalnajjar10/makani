import {setTimeout as delay} from 'node:timers/promises';
import {propertyPool} from './modules/properties/index.mjs';
import {consumePublication, deliverSavedSearchMail, deliverReportWarning, deliverViewingNotice, mailpitTransport} from './modules/engagement/index.mjs';

const origin = process.env.MAKANI_WEB_ORIGIN || 'http://localhost:3000';
import {localInbox} from './modules/engagement/index.mjs';
const transport = process.env.MAKANI_LOCAL_INBOX ? await localInbox(process.env.MAKANI_LOCAL_INBOX) : mailpitTransport(process.env.MAILPIT_URL || 'http://127.0.0.1:18025');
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
      let notices = 0;
      while (running && notices < 100 && await deliverViewingNotice(transport, origin)) notices++;
      let warnings = 0;
      while (running && warnings < 100 && await deliverReportWarning(transport, origin)) warnings++;
      if (!once && count < 100 && sends < 100 && notices < 100 && warnings < 100) await delay(1000);
      if (once && running && (count === 100 || sends === 100 || notices === 100 || warnings === 100)) continue;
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
