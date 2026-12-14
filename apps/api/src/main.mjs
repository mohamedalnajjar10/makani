import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'production') {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

const {assertProductionConfig, isProduction} = await import('./config.mjs');
assertProductionConfig();

await import('./observability.mjs');
const {createApp} = await import('./app.mjs');
const {sharedPool} = await import('./database.mjs');
const app = await createApp({bullBoard:true});
app.enableShutdownHooks();
let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  await app.close().catch(() => {});
  await sharedPool.end().catch(() => {});
};
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void shutdown(); });
const bindHost = process.env.HOST || (isProduction() ? '127.0.0.1' : '::');
await app.listen(Number(process.env.PORT || 3002), bindHost);
