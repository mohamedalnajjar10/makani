import 'server-only';
import {cookies, headers} from 'next/headers';
import {getMe, listSessions, refresh} from '@makani/api-client';

const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';
export const apiOptions = {baseUrl, cache: /** @type {const} */ ('no-store')};
export const cookieOptions = {httpOnly: true, sameSite: /** @type {const} */ ('lax'),
  secure: process.env.MAKANI_WEB_ORIGIN?.startsWith('https://') ?? false, path: '/'};

export async function protectOrigin() {
  const request = await headers();
  const origin = request.get('origin');
  const host = request.get('host');
  if (process.env.MAKANI_WEB_ORIGIN) return origin === process.env.MAKANI_WEB_ORIGIN;
  return Boolean(host && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && origin === `http://${host}`);
}

/** @param {import('@makani/api-client').Login200} tokens */
export async function writeTokens(tokens) {
  const jar = await cookies();
  jar.set('makani_access', tokens.accessToken, {...cookieOptions, maxAge: 15 * 60});
  jar.set('makani_refresh', tokens.refreshToken, {...cookieOptions, maxAge: 30 * 24 * 60 * 60});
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

export async function authenticatedOptions() {
  const token = (await cookies()).get('makani_access')?.value;
  const requestHeaders = await forwardedHeaders();
  if (token) requestHeaders.set('authorization', `Bearer ${token}`);
  return {...apiOptions, headers: requestHeaders};
}

export async function renew() {
  const jar = await cookies();
  const value = jar.get('makani_refresh')?.value;
  if (!value) return false;
  const response = await refresh({refreshToken: value}, apiOptions);
  if (response.status === 200) {
    await writeTokens(response.data);
    return true;
  }
  jar.delete('makani_access');
  jar.delete('makani_refresh');
  return false;
}

export async function account() {
  const jar = await cookies();
  if (!jar.has('makani_access')) return null;
  const response = await getMe(await authenticatedOptions()).catch(() => null);
  return response?.status === 200 ? response.data : null;
}

export async function activeSessions() {
  const jar = await cookies();
  if (!jar.has('makani_access')) return [];
  const response = await listSessions(undefined, await authenticatedOptions()).catch(() => null);
  return response?.status === 200 ? response.data.items : [];
}
