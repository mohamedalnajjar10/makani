import {getSiteUrl, isStagingEnvironment} from '#lib/seo';

export const dynamic = 'force-dynamic';

/** @returns {import('next').MetadataRoute.Robots} */
export default function robots() {
  const site = getSiteUrl();
  if (isStagingEnvironment()) {
    return {
      rules: [{userAgent: '*', disallow: '/'}],
    };
  }
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/ar/search', '/en/search', '/ar/account', '/en/account'],
      },
    ],
    sitemap: [`${site}/sitemap.xml`, `${site}/sitemap-locations.xml`, `${site}/sitemap-properties/1`],
  };
}
