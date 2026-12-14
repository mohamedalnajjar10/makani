export const apiBaseUrl = process.env.MAKANI_API_URL || 'http://localhost:3002';

export function getSiteUrl() {
  return (process.env.MAKANI_WEB_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
}

/**
 * Escapes XML special characters for safe sitemap output (F-28).
 * @param {string} value
 */
export function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Staging environments MUST block indexing via both robots.txt and meta robots
 * (Master Plan Section 24 — Phase 3 DoD).
 */
export function isStagingEnvironment() {
  const env = (process.env.MAKANI_ENV || process.env.NEXT_PUBLIC_APP_ENV || '').toLowerCase();
  return env === 'staging' || process.env.MAKANI_NOINDEX === 'true';
}

/**
 * Builds canonical + hreflang alternates (`ar-EG`, `en`, `x-default`).
 * Query parameters (filters) are intentionally omitted so filter URLs canonicalize to the base page.
 * @param {'ar' | 'en'} locale
 * @param {string} pathWithoutLocale - starts with '/' or ''
 */
export function buildAlternates(locale, pathWithoutLocale = '') {
  const site = getSiteUrl();
  const clean = pathWithoutLocale.startsWith('/') || pathWithoutLocale === ''
    ? pathWithoutLocale
    : `/${pathWithoutLocale}`;
  const arUrl = `${site}/ar${clean}`;
  const enUrl = `${site}/en${clean}`;
  return {
    canonical: locale === 'ar' ? arUrl : enUrl,
    languages: {
      'ar-EG': arUrl,
      'en': enUrl,
      'x-default': arUrl,
    },
  };
}

/**
 * @param {{noindex?: boolean}} [options]
 */
export function buildRobots(options = {}) {
  if (isStagingEnvironment()) {
    return {
      index: false,
      follow: false,
      googleBot: {index: false, follow: false},
    };
  }
  if (options.noindex) {
    return {
      index: false,
      follow: true,
    };
  }
  return {
    index: true,
    follow: true,
  };
}

/**
 * Formats whole EGP prices using Western Arabic numerals (platform default).
 * @param {number} amount
 * @param {'ar' | 'en'} locale
 */
export function formatEgp(amount, locale) {
  const formatted = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(Math.round(amount || 0));
  return locale === 'ar' ? `${formatted} ج.م` : `${formatted} EGP`;
}

/**
 * Builds JSON-LD structured data for a property page:
 * RealEstateListing + Offer + Place/GeoCoordinates (approximate public geo only).
 * @param {Record<string, any>} property
 * @param {'ar' | 'en'} locale
 * @param {string} canonicalUrl
 */
export function buildRealEstateListingJsonLd(property, locale, canonicalUrl) {
  const name = locale === 'ar' ? property.titleAr : (property.titleEn || property.titleAr);
  const description = locale === 'ar'
    ? (property.descriptionAr || property.titleAr)
    : (property.descriptionEn || property.descriptionAr || name);
  const locationNames = locale === 'ar' ? (property.locationNamesAr || []) : (property.locationNamesEn || []);

  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name,
    description,
    url: canonicalUrl,
    datePosted: new Date((property.publishedAt || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    identifier: property.refCode,
    ...(property.coverUrl ? {image: property.coverUrl.startsWith('http') ? property.coverUrl : `${getSiteUrl()}${property.coverUrl}`} : {}),
    offers: {
      '@type': 'Offer',
      price: property.priceEgp,
      priceCurrency: 'EGP',
      availability: 'https://schema.org/InStock',
      businessFunction: property.purpose === 'RENT'
        ? 'http://purl.org/goodrelations/v1#LeaseOut'
        : 'http://purl.org/goodrelations/v1#Sell',
      url: canonicalUrl,
    },
    contentLocation: {
      '@type': 'Place',
      name: locationNames.join(', '),
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'EG',
        addressRegion: locationNames[0] || '',
        addressLocality: locationNames[1] || locationNames[0] || '',
      },
      ...(property.geo ? {
        geo: {
          '@type': 'GeoCoordinates',
          latitude: property.geo.lat,
          longitude: property.geo.lng,
        },
      } : {}),
    },
  };
}

/**
 * Builds Schema.org BreadcrumbList JSON-LD.
 * @param {Array<{name: string, url: string}>} items
 */
export function buildBreadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/** @param {unknown} data */
export function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
