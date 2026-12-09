import {getSearchSitemap} from '@makani/api-client';
import {apiBaseUrl, getSiteUrl, isStagingEnvironment} from '#lib/seo';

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

  const res = await getSearchSitemap({page: String(pageNum), pageSize: '10000'}, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null);
  const properties = res?.status === 200 && res.data ? res.data.properties : [];

  const urls = properties.map(prop => {
    const path = `/property/${prop.refCode}/${prop.slug}`;
    return `  <url>
    <loc>${site}/ar${path}</loc>
    <lastmod>${prop.updatedAt}</lastmod>
    <xhtml:link rel="alternate" hreflang="ar-EG" href="${site}/ar${path}" />
    <xhtml:link rel="alternate" hreflang="en" href="${site}/en${path}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${site}/ar${path}" />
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
