import {getSearchSitemap} from '@makani/api-client';
import {apiBaseUrl, getSiteUrl, isStagingEnvironment} from '#lib/seo';

export const dynamic = 'force-dynamic';

/** @returns {Promise<import('next').MetadataRoute.Sitemap>} */
export default async function sitemap() {
  if (isStagingEnvironment()) return [];
  const site = getSiteUrl();
  const now = new Date();

  /** @type {import('next').MetadataRoute.Sitemap} */
  const entries = [
    {
      url: `${site}/ar`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 1,
      alternates: {languages: {'ar-EG': `${site}/ar`, en: `${site}/en`}},
    },
    {
      url: `${site}/ar/sale`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
      alternates: {languages: {'ar-EG': `${site}/ar/sale`, en: `${site}/en/sale`}},
    },
    {
      url: `${site}/ar/rent`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
      alternates: {languages: {'ar-EG': `${site}/ar/rent`, en: `${site}/en/rent`}},
    },
  ];

  const res = await getSearchSitemap({page: '1', pageSize: '1000'}, {
    baseUrl: apiBaseUrl,
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (res?.status === 200 && res.data) {
    for (const loc of res.data.locations || []) {
      const path = `/${loc.purpose}/${loc.categorySlug}/${loc.locationPath}`;
      entries.push({
        url: `${site}/ar${path}`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: 0.8,
        alternates: {languages: {'ar-EG': `${site}/ar${path}`, en: `${site}/en${path}`}},
      });
    }
    for (const prop of res.data.properties || []) {
      const path = `/property/${prop.refCode}/${prop.slug}`;
      entries.push({
        url: `${site}/ar${path}`,
        lastModified: new Date(prop.updatedAt),
        changeFrequency: 'daily',
        priority: 0.7,
        alternates: {languages: {'ar-EG': `${site}/ar${path}`, en: `${site}/en${path}`}},
      });
    }
  }

  return entries;
}
