import {NextResponse, type NextRequest} from 'next/server';
import {getPublicProperty} from '@makani/api-client';
import copy from '@makani/i18n/property.json';

export const config = {matcher: ['/ar/property/:path*','/en/property/:path*']};

export async function proxy(request: NextRequest) {
  if (!['GET','HEAD'].includes(request.method)) return NextResponse.next();
  const match = /^\/(ar|en)\/property\/(EG-\d{1,18})(?:\/|$)/.exec(request.nextUrl.pathname);
  if (!match) return NextResponse.next();
  const locale = match[1] === 'en' ? 'en' : 'ar';
  const ref = encodeURIComponent(match[2]);
  const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';
  const result = await getPublicProperty(ref,{baseUrl,cache:'no-store',signal:AbortSignal.timeout(3000)}).catch(() => null);
  if (result?.status !== 410) return NextResponse.next();

  const t = copy[locale];
  const status = result.data.code === 'PROPERTY_SOLD' ? t.SOLD :
    result.data.code === 'PROPERTY_RENTED' ? t.RENTED :
    result.data.code === 'PROPERTY_EXPIRED' ? t.EXPIRED : t.missing;
  const dashboard = result.data.code === 'PROPERTY_EXPIRED' ? `<a href="/${locale}/lister/dashboard">${t.dashboard}</a>` : '';
  const html = `<!doctype html><html lang="${locale}" dir="${locale==='ar'?'rtl':'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${status}</title>
<style>body{margin:0;background:#f5f5f0;color:#193831;font:1.05rem/1.7 system-ui,sans-serif}main{max-width:36rem;margin:12vh auto;padding:2rem;background:white;border-radius:1rem}h1{margin:0 0 .5rem}nav{display:flex;gap:1rem;flex-wrap:wrap}a{color:#106358}</style></head>
<body><main><h1>${status}</h1><p>${t.unavailableDescription}</p><nav><a href="/${locale}">${t.home}</a>${dashboard}</nav></main></body></html>`;
  return new Response(request.method === 'HEAD' ? null : html,{
    status:410,headers:{
      'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}
