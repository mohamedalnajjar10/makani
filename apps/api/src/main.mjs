import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

if (process.env.NODE_ENV !== 'test') {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

await import('./observability.mjs');
const {createApp} = await import('./app.mjs');
const app = await createApp();
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT || 3002), '127.0.0.1');
