import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getSearchFacets, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {BrowseView} from '#components/browse-view';
import {apiBaseUrl, buildAlternates, buildRobots, getSiteUrl} from '#lib/seo';

/** @param {{params: Promise<{locale: string}>}} props */
export async function generateMetadata({params}) {
  const {locale} = await params;
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  return {
    title: `${t('search.navSearch')} | ${t('web')}`,
    alternates: buildAlternates(safeLocale, '/search'),
    robots: buildRobots({noindex: true}),
  };
}

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<Record<string, string | string[] | undefined>>}} props */
export default async function SearchPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const rawSearch = await searchParams;

  /** @type {Record<string, string>} */
  const cleanParams = {};
  for (const [k, v] of Object.entries(rawSearch || {})) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val) cleanParams[k] = val;
  }

  const [categoriesRes, searchRes, facetsRes] = await Promise.all([
    getCategories({baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null),
    searchProperties(cleanParams, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null),
    getSearchFacets(cleanParams, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null),
  ]);

  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const searchResult = searchRes?.status === 200 ? searchRes.data : {items: [], total: 0, page: 1, totalPages: 1};
  const facetsResult = facetsRes?.status === 200 ? facetsRes.data : null;

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const site = getSiteUrl();
  const qs = new URLSearchParams(cleanParams).toString();

  return (
    <BrowseView
      locale={locale}
      heading={cleanParams.q ? `${t('search.navSearch')}: ${cleanParams.q}` : t('search.navSearch')}
      subtitle={t('search.featuredSubtitle')}
      basePath={`/${locale}/search`}
      switchLocaleHref={qs ? `/${otherLocale}/search?${qs}` : `/${otherLocale}/search`}
      breadcrumbs={[
        {name: t('search.breadcrumbHome'), href: `/${locale}`, url: `${site}/${locale}`},
        {name: t('search.navSearch'), href: `/${locale}/search`, url: `${site}/${locale}/search`},
      ]}
      initialFilters={cleanParams}
      categories={categories}
      searchResult={searchResult}
      facetsResult={facetsResult}
    />
  );
}
