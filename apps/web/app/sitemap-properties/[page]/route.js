import {getSearchSitemap} from '@makani/api-client';
import {apiBaseUrl, escapeXml, getSiteUrl, isStagingEnvironment} from '#lib/seo';

/** @param {Request} _request @param {{params: Promise<{page: string}>}} context */
export async function GET(_request, context) {
  if (isStagingEnvironment()) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
      headers: {'Content-Type': 'application/xml; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow'},
    });
  }

  const {page} = await context.params;
  const pageNum = Math.max(1, Number.parseInt(page.replace(/\.xml$/i, ''), 10) || 1);
  const site = getSiteUrl();

  const res = await getSearchSitemap({page: String(pageNum), pageSize: '10000'}, {
    baseUrl: apiBaseUrl,
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const properties = res?.status === 200 && res.data ? res.data.properties : [];

  const urls = properties.map(prop => {
    const path = `/property/${encodeURIComponent(prop.refCode)}/${encodeURIComponent(prop.slug)}`;
    const arHref = escapeXml(`${site}/ar${path}`);
    const enHref = escapeXml(`${site}/en${path}`);
    const lastmod = escapeXml(prop.updatedAt);
    return `  <url>
    <loc>${arHref}</loc>
    <lastmod>${lastmod}</lastmod>
    <xhtml:link rel="alternate" hreflang="ar-EG" href="${arHref}" />
    <xhtml:link rel="alternate" hreflang="en" href="${enHref}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${arHref}" />
  </url>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    },
  });
}
