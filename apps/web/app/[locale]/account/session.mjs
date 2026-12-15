import 'server-only';
import {cache} from 'react';
import {cookies, headers} from 'next/headers';
import {getMe, listSessions, refresh} from '@makani/api-client';
import {
  forgetRefreshToken,
  isAccessTokenUsable,
  isSecureCookieFromRequest,
  refreshSessionSingleFlight,
} from '#lib/session-refresh';

const baseUrl = process.env.MAKANI_API_URL || 'http://localhost:3002';
export const apiOptions = {baseUrl, cache: /** @type {const} */ ('no-store')};
const configuredOrigin = process.env.MAKANI_WEB_ORIGIN;
const secureCookie = configuredOrigin
  ? configuredOrigin.startsWith('https://')
  : process.env.NODE_ENV === 'production';
export const cookieOptions = {httpOnly: true, sameSite: /** @type {const} */ ('lax'),
  secure: secureCookie, path: '/'};

export async function resolveCookieOptions() {
  const incoming = await headers();
  const secure = isSecureCookieFromRequest({
    configuredOrigin: process.env.MAKANI_WEB_ORIGIN,
    nodeEnv: process.env.NODE_ENV,
    host: incoming.get('host'),
    forwardedProto: incoming.get('x-forwarded-proto'),
  });
  return {httpOnly: true, sameSite: /** @type {const} */ ('lax'), secure, path: '/'};
}

export async function protectOrigin() {
  const request = await headers();
  const origin = request.get('origin');
  const host = request.get('host');
  const configured = process.env.MAKANI_WEB_ORIGIN;
  if (configured) {
    if (origin === configured) return true;
    const isLoopbackConfigured = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(configured);
    if (isLoopbackConfigured && host && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
      return origin === `http://${host}`;
    }
    return false;
  }
  return Boolean(host && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && origin === `http://${host}`);
}

/** @param {import('@makani/api-client').Login200} tokens */
export async function writeTokens(tokens) {
  const jar = await cookies();
  const opts = await resolveCookieOptions();
  jar.set('makani_access', tokens.accessToken, {...opts, maxAge: 15 * 60});
  jar.set('makani_refresh', tokens.refreshToken, {...opts, maxAge: 30 * 24 * 60 * 60});
}

export async function clearSessionCookies() {
  const jar = await cookies();
  forgetRefreshToken(jar.get('makani_refresh')?.value);
  jar.delete('makani_access');
  jar.delete('makani_refresh');
}

export async function forwardedHeaders(extra = {}) {
  const incoming = await headers();
  const requestHeaders = new Headers(extra);
  const cfIp = incoming.get('cf-connecting-ip');
  const forwarded = incoming.get('x-forwarded-for');
  if (cfIp) requestHeaders.set('cf-connecting-ip', cfIp);
  if (forwarded) requestHeaders.set('x-forwarded-for', forwarded);
  return requestHeaders;
}

/** @param {string} [accessTokenOverride] */
export async function authenticatedOptions(accessTokenOverride) {
  const token = accessTokenOverride ?? (await cookies()).get('makani_access')?.value;
  const requestHeaders = await forwardedHeaders();
  if (token) requestHeaders.set('authorization', `Bearer ${token}`);
  return {...apiOptions, headers: requestHeaders};
}

export async function renew() {
  const jar = await cookies();
  const value = jar.get('makani_refresh')?.value;
  if (!value) return null;
  const reqHeaders = await forwardedHeaders();
  const outcome = await refreshSessionSingleFlight(
    value,
    token => refresh({refreshToken: token}, {...apiOptions, headers: reqHeaders}).catch(() => null),
  );
  if (outcome.ok) {
    await writeTokens(outcome.tokens);
    return outcome.tokens;
  }
  if (outcome.revoke) {
    forgetRefreshToken(value);
    jar.delete('makani_access');
    jar.delete('makani_refresh');
  }
  return null;
}

/**
 * Runs an authenticated Server Action API call, proactively refreshing an expired/missing
 * access token and retrying once on 401 when a valid refresh cookie is present.
 * @template {{status: number}} T
 * @param {(options: Awaited<ReturnType<typeof authenticatedOptions>>) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withSessionRetry(fn) {
  const jar = await cookies();
  const currentAccess = jar.get('makani_access')?.value;
  let initialAccess = currentAccess;
  if (!isAccessTokenUsable(currentAccess) && jar.has('makani_refresh')) {
    const refreshed = await renew();
    if (refreshed) initialAccess = refreshed.accessToken;
  }
  const first = await fn(await authenticatedOptions(initialAccess));
  if (first.status === 401) {
    const retried = await renew();
    if (retried) return fn(await authenticatedOptions(retried.accessToken));
  }
  return first;
}

/**
 * Validates that a returnUrl is a safe same-origin relative path under `/ar` or `/en`
 * (blocks open-redirect protocols, double slashes, and loops back to `/account`).
 * @param {string | undefined | null} raw
 * @param {'ar' | 'en'} locale
 */
export function sanitizeReturnUrl(raw, locale) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\') || /[\r\n]/.test(trimmed)) {
    return null;
  }
  if (!/^\/(ar|en)(\/|$|\?)/.test(trimmed)) return null;
  if (/^\/(ar|en)\/account(\/|$|\?)/.test(trimmed)) return null;
  return trimmed.startsWith(`/${locale}`) ? trimmed : trimmed;
}

export const account = cache(async function account() {
  const jar = await cookies();
  if (!jar.has('makani_access')) return null;
  const response = await getMe(await authenticatedOptions()).catch(() => null);
  return response?.status === 200 ? response.data : null;
});

export const activeSessions = cache(async function activeSessions() {
  const jar = await cookies();
  if (!jar.has('makani_access')) return [];
  const response = await listSessions(undefined, await authenticatedOptions()).catch(() => null);
  return response?.status === 200 ? response.data.items : [];
});
