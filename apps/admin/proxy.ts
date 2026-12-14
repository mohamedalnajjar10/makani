import {NextResponse, type NextRequest} from 'next/server';
import {refresh} from '@makani/api-client';

export const config = {
  matcher: ['/', '/ar', '/en', '/ar/:path*', '/en/:path*'],
};

const STAFF_ACCESS = 'makani_staff_access';
const STAFF_REFRESH = 'makani_staff_refresh';

function isSecureCookie(request: NextRequest): boolean {
  const configured = process.env.MAKANI_ADMIN_ORIGIN;
  if (configured) return configured.startsWith('https://');
  if (process.env.NODE_ENV === 'production') {
    return request.nextUrl.protocol === 'https:' || !/^(127\.0\.0\.1|localhost)$/.test(request.nextUrl.hostname);
  }
  return false;
}

function forwardedIpHeaders(request: NextRequest): Headers {
  const headers = new Headers();
  const cfIp = request.headers.get('cf-connecting-ip');
  const forwarded = request.headers.get('x-forwarded-for');
  if (cfIp) headers.set('cf-connecting-ip', cfIp);
  if (forwarded) headers.set('x-forwarded-for', forwarded);
  return headers;
}

function replaceCookieHeader(raw: string | null, updates: Record<string, string | null>): string {
  const map = new Map<string, string>();
  if (raw) {
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  for (const [name, value] of Object.entries(updates)) {
    if (value === null) map.delete(name);
    else map.set(name, value);
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/') {
    return NextResponse.redirect(new URL('/ar', request.url), 307);
  }

  if (!['GET', 'HEAD'].includes(request.method)) return NextResponse.next();

  const localeMatch = /^\/(ar|en)(?:\/|$)/.exec(request.nextUrl.pathname);
  if (!localeMatch) return NextResponse.next();
  const locale = localeMatch[1];
  const isLoginGate = request.nextUrl.pathname === `/${locale}/commerce`;

  const baseUrl = process.env.MAKANI_API_URL || 'http://localhost:3002';
  const requestHeaders = new Headers(request.headers);
  let hasAccess = request.cookies.has(STAFF_ACCESS);
  const refreshToken = request.cookies.get(STAFF_REFRESH)?.value;
  let refreshedTokens: {accessToken: string; refreshToken: string} | null = null;
  let clearAuthCookies = false;

  if (!hasAccess && refreshToken) {
    const renewed = await refresh(
      {refreshToken},
      {baseUrl, cache: 'no-store', headers: forwardedIpHeaders(request), signal: AbortSignal.timeout(4000)},
    ).catch(() => null);
    if (renewed?.status === 200) {
      refreshedTokens = renewed.data;
      hasAccess = true;
      requestHeaders.set(
        'cookie',
        replaceCookieHeader(request.headers.get('cookie'), {
          [STAFF_ACCESS]: renewed.data.accessToken,
          [STAFF_REFRESH]: renewed.data.refreshToken,
        }),
      );
    } else if (renewed && (renewed.status === 401 || Number(renewed.status) === 403)) {
      clearAuthCookies = true;
      requestHeaders.set(
        'cookie',
        replaceCookieHeader(request.headers.get('cookie'), {
          [STAFF_ACCESS]: null,
          [STAFF_REFRESH]: null,
        }),
      );
    }
  }

  const applyCookies = (response: NextResponse) => {
    const secure = isSecureCookie(request);
    if (refreshedTokens) {
      response.cookies.set(STAFF_ACCESS, refreshedTokens.accessToken, {
        httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 15 * 60,
      });
      response.cookies.set(STAFF_REFRESH, refreshedTokens.refreshToken, {
        httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 24 * 60 * 60,
      });
    } else if (clearAuthCookies) {
      response.cookies.delete(STAFF_ACCESS);
      response.cookies.delete(STAFF_REFRESH);
    }
    return response;
  };

  if (!isLoginGate && !hasAccess) {
    return applyCookies(NextResponse.redirect(new URL(`/${locale}/commerce`, request.url), 307));
  }

  return applyCookies(NextResponse.next({request: {headers: requestHeaders}}));
}
