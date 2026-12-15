import 'server-only';
import {cookies, headers} from 'next/headers';
import {refresh} from '@makani/api-client';

export const apiOptions = {baseUrl: process.env.MAKANI_API_URL || 'http://localhost:3002', cache: /** @type {const} */ ('no-store')};
export const staffCookie = 'makani_staff_access';
export const staffRefresh = 'makani_staff_refresh';

/** @param {string} [origin] */
function resolveSecureCookie(origin) {
  const target = origin || process.env.MAKANI_ADMIN_ORIGIN;
  if (target) return target.startsWith('https://');
  return process.env.NODE_ENV === 'production';
}

export async function staffForwardedHeaders(extra = {}) {
  const incoming = await headers();
  const requestHeaders = new Headers(extra);
  const cfIp = incoming.get('cf-connecting-ip');
  const forwarded = incoming.get('x-forwarded-for');
  if (cfIp) requestHeaders.set('cf-connecting-ip', cfIp);
  if (forwarded) requestHeaders.set('x-forwarded-for', forwarded);
  return requestHeaders;
}

/** @param {import('@makani/api-client').Login200} tokens @param {string} [origin] */
export async function writeStaffTokens(tokens, origin) {
  const jar = await cookies();
  const scope = {httpOnly: true, secure: resolveSecureCookie(origin), sameSite: /** @type {const} */ ('lax'), path: '/'};
  jar.set(staffCookie, tokens.accessToken, {...scope, maxAge: 900});
  jar.set(staffRefresh, tokens.refreshToken, {...scope, maxAge: 30 * 24 * 60 * 60});
}

export async function staffPublicOptions() {
  return {...apiOptions, headers: await staffForwardedHeaders()};
}

export async function staffOptions() {
  const token = (await cookies()).get(staffCookie)?.value;
  const requestHeaders = await staffForwardedHeaders();
  if (token) requestHeaders.set('authorization', 'Bearer ' + token);
  return {...apiOptions, headers: requestHeaders};
}

export async function renewStaff() {
  const jar = await cookies();
  const value = jar.get(staffRefresh)?.value;
  if (!value) return false;
  const response = await refresh({refreshToken: value}, await staffPublicOptions()).catch(() => null);
  if (response?.status === 200) {
    await writeStaffTokens(response.data);
    return true;
  }
  if (response && (response.status === 401 || Number(response.status) === 403)) {
    jar.delete({name: staffCookie, path: '/'});
    jar.delete({name: staffRefresh, path: '/'});
  }
  return false;
}

/**
 * Runs an authenticated Staff Server Action API call with one automatic refresh retry on 401.
 * @template {{status: number} | null} T
 * @param {(options: Awaited<ReturnType<typeof staffOptions>>) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withStaffRetry(fn) {
  const first = await fn(await staffOptions());
  if (first?.status === 401 && await renewStaff()) {
    return fn(await staffOptions());
  }
  return first;
}

export async function staffOrigin() {
  const request = await headers();
  const host = request.get('host');
  const reqOrigin = request.get('origin');
  const configured = process.env.MAKANI_ADMIN_ORIGIN;
  if (configured) {
    if (reqOrigin === configured) return configured;
    const isLoopbackConfigured = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(configured);
    if (isLoopbackConfigured && host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && reqOrigin === 'http://' + host) {
      return reqOrigin;
    }
    return null;
  }
  const origin = host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http://' + host : '';
  return origin && reqOrigin === origin ? origin : null;
}
