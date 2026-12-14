import {NextResponse, type NextRequest} from 'next/server';
import {getPublicProperty, refresh} from '@makani/api-client';
import copy from '@makani/i18n/property.json';

export const config = {
  matcher: ['/', '/ar', '/en', '/ar/:path*', '/en/:path*'],
};

function isSecureCookie(request: NextRequest): boolean {
  const configured = process.env.MAKANI_WEB_ORIGIN;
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

function isAccessTokenUsable(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as {exp?: unknown};
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 > Date.now() + 30_000;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/') {
    return NextResponse.redirect(new URL('/ar', request.url), 307);
  }

  if (!['GET', 'HEAD'].includes(request.method)) return NextResponse.next();

  const baseUrl = process.env.MAKANI_API_URL || 'http://localhost:3002';
  const ipHeaders = forwardedIpHeaders(request);
  const requestHeaders = new Headers(request.headers);

  let refreshedTokens: {accessToken: string; refreshToken: string} | null = null;
  let clearAuthCookies = false;

  const accessToken = request.cookies.get('makani_access')?.value;
  const hasUsableAccess = isAccessTokenUsable(accessToken);
  const refreshToken = request.cookies.get('makani_refresh')?.value;
  if (!hasUsableAccess && refreshToken) {
    const renewed = await refresh(
      {refreshToken},
      {baseUrl, cache: 'no-store', headers: ipHeaders, signal: AbortSignal.timeout(4000)},
    ).catch(() => null);
    if (renewed?.status === 200) {
      refreshedTokens = renewed.data;
      requestHeaders.set(
        'cookie',
        replaceCookieHeader(request.headers.get('cookie'), {
          makani_access: renewed.data.accessToken,
          makani_refresh: renewed.data.refreshToken,
        }),
      );
    } else if (renewed && (renewed.status === 401 || Number(renewed.status) === 403)) {
      clearAuthCookies = true;
      requestHeaders.set(
        'cookie',
        replaceCookieHeader(request.headers.get('cookie'), {
          makani_access: null,
          makani_refresh: null,
        }),
      );
    }
  }

  const applyCookies = (response: NextResponse) => {
    const secure = isSecureCookie(request);
    if (refreshedTokens) {
      response.cookies.set('makani_access', refreshedTokens.accessToken, {
        httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 15 * 60,
      });
      response.cookies.set('makani_refresh', refreshedTokens.refreshToken, {
        httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 24 * 60 * 60,
      });
    } else if (clearAuthCookies) {
      response.cookies.delete('makani_access');
      response.cookies.delete('makani_refresh');
    }
    return response;
  };

  const match = /^\/(ar|en)\/property\/(EG-\d{1,18})(?:\/|$)/.exec(request.nextUrl.pathname);
  if (match) {
    const locale = match[1] === 'en' ? 'en' : 'ar';
    const ref = encodeURIComponent(match[2]);
    const result = await getPublicProperty(ref, {
      baseUrl, cache: 'no-store', headers: ipHeaders, signal: AbortSignal.timeout(3000),
    }).catch(() => null);
    if (result?.status === 410) {
      const t = copy[locale];
      const status = result.data.code === 'PROPERTY_SOLD' ? t.SOLD :
        result.data.code === 'PROPERTY_RENTED' ? t.RENTED :
        result.data.code === 'PROPERTY_EXPIRED' ? t.EXPIRED : t.missing;
      const dashboard = result.data.code === 'PROPERTY_EXPIRED'
        ? `<a href="/${locale}/lister/dashboard">${t.dashboard}</a>`
        : '';
      const html = `<!doctype html><html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${status}</title>
<style>body{margin:0;background:#f5f5f0;color:#193831;font:1.05rem/1.7 system-ui,sans-serif}main{max-width:36rem;margin:12vh auto;padding:2rem;background:white;border-radius:1rem}h1{margin:0 0 .5rem}nav{display:flex;gap:1rem;flex-wrap:wrap}a{color:#106358}</style></head>
<body><main><h1>${status}</h1><p>${t.unavailableDescription}</p><nav><a href="/${locale}">${t.home}</a>${dashboard}</nav></main></body></html>`;
      return applyCookies(new NextResponse(request.method === 'HEAD' ? null : html, {
        status: 410,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        },
      }));
    }
  }

  return applyCookies(NextResponse.next({request: {headers: requestHeaders}}));
}
