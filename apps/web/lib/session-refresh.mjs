import {createHash} from 'node:crypto';

/**
 * @typedef {{accessToken: string, refreshToken: string}} SessionTokens
 * @typedef {{ok: true, tokens: SessionTokens, status: 200, deduplicated: boolean}
 *   | {ok: false, revoke: boolean, status: number, deduplicated: boolean}} RefreshOutcome
 * @typedef {{
 *   inFlight: Map<string, Promise<RefreshOutcome>>,
 *   recent: Map<string, {tokens: SessionTokens, expiresAt: number}>,
 * }} CoordinatorState
 */

const COORDINATOR_KEY = Symbol.for('makani.web.sessionRefreshCoordinator');
const RECENT_ROTATION_TTL_MS = 10_000;
const MAX_RECENT_ENTRIES = 2_000;

/** @returns {CoordinatorState} */
function getCoordinator() {
  const holder = /** @type {Record<symbol, CoordinatorState | undefined>} */ (/** @type {unknown} */ (globalThis));
  if (!holder[COORDINATOR_KEY]) {
    holder[COORDINATOR_KEY] = {
      inFlight: new Map(),
      recent: new Map(),
    };
  }
  return holder[COORDINATOR_KEY];
}

/** @param {string} refreshToken */
function hashToken(refreshToken) {
  return createHash('sha256').update(refreshToken).digest('hex');
}

/** @param {Map<string, {tokens: SessionTokens, expiresAt: number}>} recent @param {number} nowMs */
function pruneRecent(recent, nowMs) {
  for (const [key, entry] of recent.entries()) {
    if (entry.expiresAt <= nowMs) recent.delete(key);
  }
  while (recent.size > MAX_RECENT_ENTRIES) {
    const oldest = recent.keys().next().value;
    if (oldest === undefined) break;
    recent.delete(oldest);
  }
}

/**
 * Determines whether auth cookies should carry the `Secure` attribute.
 * Shared by `proxy.ts` and `session.mjs` so middleware and Server Actions always agree,
 * including local production builds (`next start`) on HTTP loopback (`localhost` / `127.0.0.1`).
 * @param {{
 *   configuredOrigin?: string,
 *   nodeEnv?: string,
 *   host?: string | null,
 *   forwardedProto?: string | null,
 *   protocol?: string | null,
 * }} params
 */
export function isSecureCookieFromRequest({configuredOrigin, nodeEnv, host, forwardedProto, protocol}) {
  if (configuredOrigin) return configuredOrigin.startsWith('https://');
  if (nodeEnv === 'production') {
    const proto = (forwardedProto?.split(',')[0]?.trim() || protocol || '').replace(/:$/, '').toLowerCase();
    if (proto === 'https') return true;
    const rawHost = (host || '').trim();
    const hostname = rawHost.startsWith('[')
      ? rawHost.slice(1, rawHost.indexOf(']') === -1 ? undefined : rawHost.indexOf(']'))
      : rawHost.split(':')[0];
    return !/^(127\.0\.0\.1|localhost|::1)$/i.test(hostname);
  }
  return false;
}

/**
 * Checks whether a JWT access token is structurally valid and has at least `skewMs` left before `exp`.
 * @param {string | undefined} token
 * @param {number} [nowMs]
 * @param {number} [skewMs]
 */
export function isAccessTokenUsable(token, nowMs = Date.now(), skewMs = 30_000) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    const payload = /** @type {{exp?: unknown}} */ (JSON.parse(Buffer.from(padded, 'base64').toString('utf8')));
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 > nowMs + skewMs;
  } catch {
    return false;
  }
}

/**
 * Coordinates refresh-token rotation across concurrent requests (e.g. parallel Next.js RSC
 * prefetches, multi-tab navigations, and Server Actions) so the same one-time refresh token is
 * never sent twice to `/v1/auth/refresh`, which would otherwise trigger backend token-reuse
 * family revocation and unexpectedly log the user out.
 *
 * Does NOT weaken backend reuse detection: only deduplicates legitimate same-process concurrent
 * arrivals within a short grace window (`RECENT_ROTATION_TTL_MS`) using a SHA-256 token key.
 *
 * @param {string} refreshToken
 * @param {(token: string) => Promise<{status: number, data?: unknown} | null>} performRefresh
 * @param {number} [nowMs]
 * @returns {Promise<RefreshOutcome>}
 */
export async function refreshSessionSingleFlight(refreshToken, performRefresh, nowMs = Date.now()) {
  const state = getCoordinator();
  pruneRecent(state.recent, nowMs);
  const key = hashToken(refreshToken);

  const cached = state.recent.get(key);
  if (cached && cached.expiresAt > nowMs) {
    return {ok: true, tokens: cached.tokens, status: 200, deduplicated: true};
  }

  const existing = state.inFlight.get(key);
  if (existing) {
    const shared = await existing;
    return {...shared, deduplicated: true};
  }

  /** @type {Promise<RefreshOutcome>} */
  const work = (async () => {
    const response = await performRefresh(refreshToken).catch(() => null);
    if (
      response?.status === 200
      && response.data
      && typeof response.data === 'object'
      && 'accessToken' in response.data
      && 'refreshToken' in response.data
      && typeof response.data.accessToken === 'string'
      && typeof response.data.refreshToken === 'string'
    ) {
      const tokens = {
        accessToken: response.data.accessToken,
        refreshToken: response.data.refreshToken,
      };
      const completedAt = Date.now();
      pruneRecent(state.recent, completedAt);
      state.recent.set(key, {tokens, expiresAt: completedAt + RECENT_ROTATION_TTL_MS});
      return {ok: true, tokens, status: 200, deduplicated: false};
    }
    if (response && (response.status === 401 || Number(response.status) === 403)) {
      state.recent.delete(key);
      return {ok: false, revoke: true, status: response.status, deduplicated: false};
    }
    return {ok: false, revoke: false, status: response?.status ?? 0, deduplicated: false};
  })();

  state.inFlight.set(key, work);
  try {
    return await work;
  } finally {
    state.inFlight.delete(key);
  }
}

/**
 * Evicts a refresh token from the in-memory grace cache (called on logout / account deletion).
 * @param {string | undefined | null} refreshToken
 */
export function forgetRefreshToken(refreshToken) {
  if (!refreshToken) return;
  const state = getCoordinator();
  state.recent.delete(hashToken(refreshToken));
}

/**
 * Clears all in-memory coordinator state (for automated unit tests).
 */
export function clearRefreshCoordinatorState() {
  const state = getCoordinator();
  state.inFlight.clear();
  state.recent.clear();
}
