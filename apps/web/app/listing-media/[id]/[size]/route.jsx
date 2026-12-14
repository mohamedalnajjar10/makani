import {listingMediaSize, listingCursor} from '@makani/validation';

const PUBLIC_CACHE = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=600';
const PRIVATE_NO_STORE = 'private, no-store';

/** @param {Request} request @param {{params:Promise<{id:string,size:string}>}} context */
export async function GET(request, {params}) {
  const {id, size} = await params;
  if (!listingCursor.safeParse(id).success || !listingMediaSize.safeParse(size).success) {
    return new Response(null, {status: 404, headers: {'Cache-Control': PRIVATE_NO_STORE}});
  }
  const base = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';
  const upstream = await fetch(new URL('/v1/public/property-media/' + id + '/' + size, base), {
    cache: 'no-store',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
  }).catch(() => null);
  if (!upstream) {
    return new Response(null, {status: 502, headers: {'Cache-Control': PRIVATE_NO_STORE}});
  }
  if (!upstream.ok) {
    return new Response(null, {status: upstream.status, headers: {'Cache-Control': PRIVATE_NO_STORE}});
  }
  return new Response(upstream.body, {
    headers: {
      'Cache-Control': PUBLIC_CACHE,
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
