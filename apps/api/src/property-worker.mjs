import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const envPath = fileURLToPath(new URL('../.env',import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
const {createDevBuckets,maintainProperties,propertyPool,relayPropertyEvent} = await import('./modules/properties/index.mjs');
try {
  if (process.argv.includes('--init-storage')) await createDevBuckets();
  else if (process.argv.includes('--once')) {
    await maintainProperties();
    while (await relayPropertyEvent()) { /* drain queued property events */ }
  } else {
    let running = true;
    let nextMaintenance = 0;
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{ running = false; });
    while (running) {
      try {
        if (Date.now() >= nextMaintenance) {
          nextMaintenance = Date.now() + 60_000;
          await maintainProperties();
        }
        if (!await relayPropertyEvent()) await delay(1000);
      } catch {
        process.stderr.write('Property worker operation failed; retrying\n');
        await delay(5000);
      }
    }
  }
} finally {
  await propertyPool.end();
}
