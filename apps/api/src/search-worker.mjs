import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'production') {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

const {applyNextSearchSetting, restoreAppliedSynonyms, SearchService} = await import('./modules/search/index.mjs');

const pollIntervalMs = Number(process.env.SEARCH_OUTBOX_POLL_MS || 500);
const reconcileIntervalMs = Number(process.env.SEARCH_RECONCILE_MS || 60 * 60 * 1000);
const once = process.argv.includes('--once');
const rebuild = process.argv.includes('--rebuild');
const reconcile = process.argv.includes('--reconcile');

const service = new SearchService();

async function run() {
  if (rebuild) {
    const result = await service.indexer.rebuildIndex();
    console.log(JSON.stringify({event: 'search.rebuild', ...result}));
    return;
  }

  if (reconcile) {
    const result = await service.indexer.reconcileIndex();
    console.log(JSON.stringify({event: 'search.reconcile', ...result}));
    return;
  }

  await service.ensureBootstrapped();
  await restoreAppliedSynonyms(service);

  if (once) {
    while(await applyNextSearchSetting(service)) { /* drain queued settings */ }
    const result = await service.indexer.drainOutboxBatch(500);
    console.log(JSON.stringify({event: 'search.outbox.drain', ...result}));
    return;
  }

  let lastReconcile = Date.now();
  let stopped = false;
  const stop = () => { stopped = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  while (!stopped) {
    try {
      await applyNextSearchSetting(service);
      const drained = await service.indexer.drainOutboxBatch(500);
      if (drained.processed > 0) {
        console.log(JSON.stringify({event: 'search.outbox.drain', ...drained}));
      }
      if (Date.now() - lastReconcile >= reconcileIntervalMs) {
        const rec = await service.indexer.reconcileIndex();
        console.log(JSON.stringify({event: 'search.reconcile', ...rec}));
        lastReconcile = Date.now();
      }
    } catch (error) {
      console.error(JSON.stringify({event: 'search.worker.error', message: error instanceof Error ? error.message : 'unknown'}));
    }
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
  }
}

try {
  await run();
} finally {
  await service.onModuleDestroy();
}
