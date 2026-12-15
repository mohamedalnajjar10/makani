import {cache} from 'react';
import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getSearchFacets, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {BrowseView} from '#components/browse-view';
import {apiBaseUrl, buildAlternates, buildRobots, getSiteUrl} from '#lib/seo';
import {forwardedHeaders} from '../account/session.mjs';

export const dynamic = 'force-dynamic';

/** @param {string} purpose */
function toApiPurpose(purpose) {
  if (purpose === 'sale') return 'SALE';
  if (purpose === 'rent') return 'RENT';
  return null;
}

const fetchPurposeSummary = cache(async (/** @type {'SALE' | 'RENT'} */ apiPurpose) =>
  searchProperties({purpose: apiPurpose}, {baseUrl: apiBaseUrl, next: {revalidate: 300}}).catch(() => null),
);

/** @param {{params: Promise<{locale: string, purpose: string}>}} props */
export async function generateMetadata({params}) {
  const {locale, purpose} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if ((locale !== 'ar' && locale !== 'en') || !apiPurpose) notFound();
  const safeLocale = locale;
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  const res = await fetchPurposeSummary(apiPurpose);
  const total = Number(res?.status === 200 ? res.data?.total ?? 0 : 0);
  const label = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');
  return {
    title: `${label} | ${t('web')}`,
    alternates: buildAlternates(safeLocale, `/${purpose}`),
    robots: buildRobots({noindex: total < 3}),
  };
}

/** @param {{params: Promise<{locale: string, purpose: string}>, searchParams: Promise<Record<string, string | string[] | undefined>>}} props */
export default async function PurposeBrowsePage({params, searchParams}) {
  const {locale, purpose} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if ((locale !== 'ar' && locale !== 'en') || !apiPurpose) notFound();

  const rawSearch = await searchParams;
  /** @type {Record<string, string>} */
  const query = {purpose: apiPurpose};
  let hasExtraFilters = false;
  for (const [k, v] of Object.entries(rawSearch || {})) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val && k !== 'purpose') {
      query[k] = val;
      hasExtraFilters = true;
    }
  }

  const dynamicOpts = hasExtraFilters
    ? {baseUrl: apiBaseUrl, cache: /** @type {const} */ ('no-store'), headers: await forwardedHeaders()}
    : {baseUrl: apiBaseUrl, next: {revalidate: 300}};

  const [categoriesRes, searchRes, facetsRes] = await Promise.all([
    getCategories({baseUrl: apiBaseUrl, next: {revalidate: 300}}).catch(() => null),
    hasExtraFilters ? searchProperties(query, dynamicOpts).catch(() => null) : fetchPurposeSummary(apiPurpose),
    getSearchFacets(query, dynamicOpts).catch(() => null),
  ]);

  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const searchResult = searchRes?.status === 200 ? searchRes.data : {items: [], total: 0, page: 1, totalPages: 1};
  const facetsResult = facetsRes?.status === 200 ? facetsRes.data : null;

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const site = getSiteUrl();
  const label = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');

  return (
    <BrowseView
      locale={locale}
      heading={label}
      subtitle={t('search.featuredSubtitle')}
      basePath={`/${locale}/${purpose}`}
      switchLocaleHref={`/${otherLocale}/${purpose}`}
      breadcrumbs={[
        {name: t('search.breadcrumbHome'), href: `/${locale}`, url: `${site}/${locale}`},
        {name: label, href: `/${locale}/${purpose}`, url: `${site}/${locale}/${purpose}`},
      ]}
      initialFilters={query}
      categories={categories}
      searchResult={searchResult}
      facetsResult={facetsResult}
      isThinPage={Number(searchResult.total ?? 0) < 3}
    />
  );
}
