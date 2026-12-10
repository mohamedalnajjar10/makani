import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getSearchFacets, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {BrowseView} from '#components/browse-view';
import {apiBaseUrl, buildAlternates, buildRobots, getSiteUrl} from '#lib/seo';

export const revalidate = 300;

/** @param {string} purpose */
function toApiPurpose(purpose) {
  if (purpose === 'sale') return 'SALE';
  if (purpose === 'rent') return 'RENT';
  return null;
}

/** @param {{params: Promise<{locale: string, purpose: string, category: string}>}} props */
export async function generateMetadata({params}) {
  const {locale, purpose, category} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if (!apiPurpose) return {};
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  const res = await searchProperties({purpose: apiPurpose, category, limit: '1'}, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null);
  const total = Number(res?.status === 200 ? res.data?.total ?? 0 : 0);
  const purposeLabel = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');
  return {
    title: `${category} ${purposeLabel} | ${t('web')}`,
    alternates: buildAlternates(safeLocale, `/${purpose}/${category}`),
    robots: buildRobots({noindex: total < 3}),
  };
}

/** @param {{params: Promise<{locale: string, purpose: string, category: string}>, searchParams: Promise<Record<string, string | string[] | undefined>>}} props */
export default async function CategoryBrowsePage({params, searchParams}) {
  const {locale, purpose, category} = await params;
  const apiPurpose = toApiPurpose(purpose);
  if ((locale !== 'ar' && locale !== 'en') || !apiPurpose) notFound();

  const rawSearch = await searchParams;
  /** @type {Record<string, string>} */
  const query = {purpose: apiPurpose, category};
  for (const [k, v] of Object.entries(rawSearch || {})) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val && k !== 'purpose' && k !== 'category') query[k] = val;
  }

  const [categoriesRes, searchRes, facetsRes] = await Promise.all([
    getCategories({baseUrl: apiBaseUrl}).catch(() => null),
    searchProperties(query, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null),
    getSearchFacets(query, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null),
  ]);

  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const activeCat = categories.find(c => c.slug === category);
  const searchResult = searchRes?.status === 200 ? searchRes.data : {items: [], total: 0, page: 1, totalPages: 1};
  const facetsResult = facetsRes?.status === 200 ? facetsRes.data : null;

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const site = getSiteUrl();
  const purposeLabel = apiPurpose === 'SALE' ? t('search.navSale') : t('search.navRent');
  const catLabel = activeCat ? (locale === 'ar' ? activeCat.nameAr : activeCat.nameEn) : category;

  return (
    <BrowseView
      locale={locale}
      heading={`${catLabel} ${purposeLabel}`}
      subtitle={t('search.featuredSubtitle')}
      basePath={`/${locale}/${purpose}/${category}`}
      switchLocaleHref={`/${otherLocale}/${purpose}/${category}`}
      breadcrumbs={[
        {name: t('search.breadcrumbHome'), href: `/${locale}`, url: `${site}/${locale}`},
        {name: purposeLabel, href: `/${locale}/${purpose}`, url: `${site}/${locale}/${purpose}`},
        {name: catLabel, href: `/${locale}/${purpose}/${category}`, url: `${site}/${locale}/${purpose}/${category}`},
      ]}
      initialFilters={query}
      categories={categories}
      searchResult={searchResult}
      facetsResult={facetsResult}
      isThinPage={Number(searchResult.total ?? 0) < 3}
    />
  );
}
