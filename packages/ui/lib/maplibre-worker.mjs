export const MAPLIBRE_WORKER_PATH = '/maplibre-gl-worker.mjs';

/**
 * Configures MapLibre GL JS to load its Web Worker from the app's absolute
 * same-origin `/maplibre-gl-worker.mjs` endpoint, preventing relative chunk
 * URL resolution failures under Next.js Turbopack on nested routes.
 *
 * @param {{setWorkerUrl?: (url: string) => void}} maplibregl
 */
export function configureMapLibreWorker(maplibregl) {
  if (typeof window === 'undefined' || typeof maplibregl?.setWorkerUrl !== 'function') return;
  maplibregl.setWorkerUrl(`${window.location.origin}${MAPLIBRE_WORKER_PATH}`);
}
