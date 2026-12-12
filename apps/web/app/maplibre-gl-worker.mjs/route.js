import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';

export const runtime = 'nodejs';

/** @type {string | null} */
let cachedWorkerSource = null;

function resolveWorkerPath() {
  const rel = 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs';
  const candidates = [
    resolve(process.cwd(), rel),
    resolve(process.cwd(), '..', '..', rel),
    resolve(process.cwd(), 'apps', 'web', rel),
  ];
  for (const candidate of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) return candidate;
  }
  throw new Error('maplibre-gl-worker.mjs not found');
}

function getWorkerSource() {
  if (cachedWorkerSource === null) {
    cachedWorkerSource = readFileSync(/*turbopackIgnore: true*/ resolveWorkerPath(), 'utf8').replace(/\n\/\/# sourceMappingURL=.*$/u, '');
  }
  return cachedWorkerSource;
}

export async function GET() {
  return new Response(getWorkerSource(), {
    status: 200,
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
