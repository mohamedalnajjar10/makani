import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

if (process.env.NODE_ENV !== 'test') {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

await import('./observability.mjs');
const {createApp} = await import('./app.mjs');
const app = await createApp({bullBoard:true});
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT || 3002), process.env.HOST || '127.0.0.1');
