import {getSearchSitemap} from '@makani/api-client';
import {apiBaseUrl, escapeXml, getSiteUrl, isStagingEnvironment} from '#lib/seo';

export async function GET() {
  if (isStagingEnvironment()) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
      headers: {'Content-Type': 'application/xml; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow'},
    });
  }

  const site = getSiteUrl();
  const res = await getSearchSitemap({page: '1', pageSize: '1000'}, {
    baseUrl: apiBaseUrl,
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const locations = res?.status === 200 && res.data ? res.data.locations : [];

  const urls = locations.map(loc => {
    const path = `/${loc.purpose}/${loc.categorySlug}/${loc.locationPath}`;
    const arHref = escapeXml(`${site}/ar${path}`);
    const enHref = escapeXml(`${site}/en${path}`);
    return `  <url>
    <loc>${arHref}</loc>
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
