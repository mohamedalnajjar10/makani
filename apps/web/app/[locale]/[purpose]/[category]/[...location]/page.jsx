import {cache} from 'react';
import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getSearchFacets, listPublicSponsors, resolveLocation, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {BrowseView} from '#components/browse-view';
import {SponsorCards} from '../../../sponsors/cards.jsx';
import {apiBaseUrl, buildAlternates, buildRobots, getSiteUrl} from '#lib/seo';
import {forwardedHeaders} from '../../../account/session.mjs';

export const dynamic = 'force-dynamic';

/** @param {string} purpose */
function toApiPurpose(purpose) {
  if (purpose === 'sale') return 'SALE';
  if (purpose === 'rent') return 'RENT';
  return null;
}

/** @param {string[]} segments */
function locationFiltersFromSegments(segments) {
  /** @type {Record<string, string>} */
  const filters = {};
  if (segments[0]) filters.gov = segments[0];
  if (segments[1]) filters.city = segments[1];
  if (segments[2]) filters.district = segments[2];
  if (segments[3]) filters.compound = segments[3];
  return filters;
}

const fetchCategories = cache(async () =>
  getCategories({baseUrl: apiBaseUrl, next: {revalidate: 300}}).catch(() => null),
);

const fetchResolvedLocation = cache(async (/** @type {string} */ locPath) =>
  resolveLocation({path: locPath}, {baseUrl: apiBaseUrl, next: {revalidate: 300}}).catch(() => null),
);

const fetchLocationSummary = cache(async (/** @type {'SALE' | 'RENT'} */ apiPurpose, /** @type {string} */ category, /** @type {string} */ locPath) =>
  searchProperties(
    {purpose: apiPurpose, category, ...locationFiltersFromSegments(locPath.split('/'))},
    {baseUrl: apiBaseUrl, next: {revalidate: 300}},
  ).catch(() => null),
);

/** @param {{params: Promise<{locale: string, purpose: string, category: string, location: string[]}>}} props */
export async function generateMetadata({params}) {
  const {locale, purpose, category, location} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if ((locale !== 'ar' && locale !== 'en') || !apiPurpose || !Array.isArray(location) || location.length === 0 || location.length > 4) {
    notFound();
  }
  const safeLocale = locale;
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  const locPath = location.join('/');
  const [categoriesRes, resolvedRes, res] = await Promise.all([
    fetchCategories(),
    fetchResolvedLocation(locPath),
    fetchLocationSummary(apiPurpose, category, locPath),
  ]);
  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const activeCat = categories.find(c => c.slug === category);
  if (categories.length > 0 && !activeCat) notFound();
  if (resolvedRes && (resolvedRes.status === 404 || resolvedRes.status === 400)) notFound();
  const resolvedChain = resolvedRes?.status === 200 && Array.isArray(resolvedRes.data) ? resolvedRes.data : [];
  if (resolvedRes?.status === 200 && resolvedChain.length !== location.length) notFound();
  const total = Number(res?.status === 200 ? res.data?.total ?? 0 : 0);
  const purposeLabel = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');
  const catLabel = activeCat ? (safeLocale === 'ar' ? activeCat.nameAr : activeCat.nameEn) : category;
  const locNames = resolvedChain.length === location.length
    ? resolvedChain.map(item => (safeLocale === 'ar' ? item.nameAr : item.nameEn)).join(' / ')
    : location.join(' / ');
  return {
    title: `${catLabel} ${purposeLabel} — ${locNames} | ${t('web')}`,
    alternates: buildAlternates(safeLocale, `/${purpose}/${category}/${locPath}`),
    robots: buildRobots({noindex: total < 3}),
  };
}

/** @param {{params: Promise<{locale: string, purpose: string, category: string, location: string[]}>, searchParams: Promise<Record<string, string | string[] | undefined>>}} props */
export default async function HierarchicalLocationPage({params, searchParams}) {
  const {locale, purpose, category, location} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if ((locale !== 'ar' && locale !== 'en') || !apiPurpose || !Array.isArray(location) || location.length === 0 || location.length > 4) {
    notFound();
  }

  const locPath = location.join('/');
  const rawSearch = await searchParams;
  /** @type {Record<string, string>} */
  const query = {
    purpose: apiPurpose,
    category,
    ...locationFiltersFromSegments(location),
  };
  let hasExtraFilters = false;
  for (const [k, v] of Object.entries(rawSearch || {})) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val && !(k in query)) {
      query[k] = val;
      hasExtraFilters = true;
    }
  }

  const dynamicOpts = hasExtraFilters
    ? {baseUrl: apiBaseUrl, cache: /** @type {const} */ ('no-store'), headers: await forwardedHeaders()}
    : {baseUrl: apiBaseUrl, next: {revalidate: 300}};

  const [categoriesRes, resolvedRes, searchRes, facetsRes] = await Promise.all([
    fetchCategories(),
    fetchResolvedLocation(locPath),
    hasExtraFilters ? searchProperties(query, dynamicOpts).catch(() => null) : fetchLocationSummary(apiPurpose, category, locPath),
    getSearchFacets(query, dynamicOpts).catch(() => null),
  ]);

  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const activeCat = categories.find(c => c.slug === category);
  if (categories.length > 0 && !activeCat) notFound();
  if (resolvedRes && (resolvedRes.status === 404 || resolvedRes.status === 400)) notFound();

  const resolvedChain = resolvedRes?.status === 200 && Array.isArray(resolvedRes.data) ? resolvedRes.data : [];
  if (resolvedRes?.status === 200 && resolvedChain.length !== location.length) notFound();

  const idOf = (/** @type {string} */ level) => resolvedChain.find(item => item.type === level)?.id;
  const city = idOf('CITY');
  const sponsors = city
    ? await listPublicSponsors(
        {
          gov: String(idOf('GOVERNORATE') ?? '') || undefined,
          city: String(city),
          district: String(idOf('DISTRICT') ?? '') || undefined,
          category: activeCat ? String(activeCat.id) : undefined,
        },
        {baseUrl: apiBaseUrl, next: {revalidate: 300}},
      ).catch(() => null)
    : null;
  const searchResult = searchRes?.status === 200 ? searchRes.data : {items: [], total: 0, page: 1, totalPages: 1};
  const facetsResult = facetsRes?.status === 200 ? facetsRes.data : null;

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const site = getSiteUrl();
  const purposeLabel = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');
  const catLabel = activeCat ? (locale === 'ar' ? activeCat.nameAr : activeCat.nameEn) : category;

  const breadcrumbs = [
    {name: t('search.breadcrumbHome'), href: `/${locale}`, url: `${site}/${locale}`},
    {name: purposeLabel, href: `/${locale}/${purpose}`, url: `${site}/${locale}/${purpose}`},
    {name: catLabel, href: `/${locale}/${purpose}/${category}`, url: `${site}/${locale}/${purpose}/${category}`},
  ];

  let runningPath = '';
  for (let i = 0; i < location.length; i++) {
    const seg = location[i];
    runningPath = runningPath ? `${runningPath}/${seg}` : seg;
    const match = resolvedChain[i];
    const segName = match ? (locale === 'ar' ? match.nameAr : match.nameEn) : seg;
    breadcrumbs.push({
      name: segName,
      href: `/${locale}/${purpose}/${category}/${runningPath}`,
      url: `${site}/${locale}/${purpose}/${category}/${runningPath}`,
    });
  }

  const lastLocationName = breadcrumbs[breadcrumbs.length - 1]?.name || locPath;

  return (
    <BrowseView
      locale={locale}
      heading={`${catLabel} ${purposeLabel} — ${lastLocationName}`}
      subtitle={t('search.featuredSubtitle')}
      basePath={`/${locale}/${purpose}/${category}/${locPath}`}
      switchLocaleHref={`/${otherLocale}/${purpose}/${category}/${locPath}`}
      breadcrumbs={breadcrumbs}
      initialFilters={query}
      sponsors={sponsors?.status === 200 && <SponsorCards locale={locale} slots={sponsors.data} />}
      categories={categories}
      searchResult={searchResult}
      facetsResult={facetsResult}
      isThinPage={Number(searchResult.total ?? 0) < 3}
    />
  );
}
