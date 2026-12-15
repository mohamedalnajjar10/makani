import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

export const runtime = 'nodejs';

/** @type {string | null} */
let cachedWorkerSource = null;

function resolveWorkerPath() {
  const pkgPath = resolve(process.cwd(), 'package.json');
  if (existsSync(/*turbopackIgnore: true*/ pkgPath)) {
    try {
      const runtimeRequire = createRequire(/*turbopackIgnore: true*/ pkgPath);
      const spec = ['maplibre-gl', 'dist', 'maplibre-gl-worker.mjs'].join('/');
      const resolved = runtimeRequire.resolve(spec);
      if (typeof resolved === 'string' && existsSync(/*turbopackIgnore: true*/ resolved)) {
        return resolved;
      }
    } catch {
      // Fallback to explicit filesystem search below
    }
  }
  const rel = 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs';
  const candidates = [
    resolve(process.cwd(), rel),
    resolve(process.cwd(), '..', '..', rel),
    resolve(process.cwd(), 'apps', 'admin', rel),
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
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
