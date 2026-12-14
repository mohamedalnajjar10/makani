import {NextResponse} from 'next/server';
import {getSearchMapClusters, searchProperties} from '@makani/api-client';
import {apiBaseUrl} from '#lib/seo';

export const dynamic = 'force-dynamic';

/** @param {Request} request */
export async function GET(request) {
  const {searchParams} = new URL(request.url);
  const bbox = searchParams.get('bbox');
  const zoom = searchParams.get('zoom') || '10';
  const purpose = searchParams.get('purpose') || undefined;
  if (!bbox) {
    return NextResponse.json({error: 'bbox is required'}, {status: 400});
  }

  const headers = new Headers();
  const cfIp = request.headers.get('cf-connecting-ip');
  const forwarded = request.headers.get('x-forwarded-for');
  if (cfIp) headers.set('cf-connecting-ip', cfIp);
  if (forwarded) headers.set('x-forwarded-for', forwarded);

  const opts = {baseUrl: apiBaseUrl, cache: /** @type {const} */ ('no-store'), headers, signal: AbortSignal.timeout(8000)};
  const clusterQuery = purpose ? {bbox, zoom, purpose} : {bbox, zoom};
  const propQuery = purpose ? {bbox, limit: '20', purpose} : {bbox, limit: '20'};

  const [cRes, pRes] = await Promise.all([
    getSearchMapClusters(clusterQuery, opts).catch(() => null),
    searchProperties(propQuery, opts).catch(() => null),
  ]);

  if (!cRes || !pRes || (cRes.status >= 400 && pRes.status >= 400)) {
    return NextResponse.json({error: 'Map search unavailable'}, {status: 502});
  }

  return NextResponse.json({
    clusters: cRes.status === 200 ? (cRes.data?.clusters || []) : [],
    items: pRes.status === 200 ? (pRes.data?.items || []) : [],
  });
}
