import {randomUUID} from 'node:crypto';
import {notFound} from 'next/navigation';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {savedSearchFilters} from '@makani/validation';
import {AppLink} from '#components/app-link';
import {account, forwardedHeaders} from '../account/session.mjs';
import {saveSearch} from '../saved-searches/actions.mjs';
import {SavedSearchPreferences} from '../saved-searches/preferences.jsx';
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

  const reqHeaders = await forwardedHeaders();
  const [viewer, categoriesRes, searchRes, facetsRes] = await Promise.all([
    account(),
    getCategories({baseUrl: apiBaseUrl, next: {revalidate: 300}}).catch(() => null),
    searchProperties(cleanParams, {baseUrl: apiBaseUrl, cache: 'no-store', headers: reqHeaders}).catch(() => null),
    getSearchFacets(cleanParams, {baseUrl: apiBaseUrl, cache: 'no-store', headers: reqHeaders}).catch(() => null),
  ]);

  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data) ? categoriesRes.data : [];
  const searchResult = searchRes?.status === 200 ? searchRes.data : {items: [], total: 0, page: 1, totalPages: 1};
  const facetsResult = facetsRes?.status === 200 ? facetsRes.data : null;

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const site = getSiteUrl();
  const qs = new URLSearchParams(cleanParams).toString();
  const currentSearchHref = qs ? `/${locale}/search?${qs}` : `/${locale}/search`;
  const accountReturnHref = `/${locale}/account?returnUrl=${encodeURIComponent(currentSearchHref)}`;
  const filters = savedSearchFilters.safeParse(Object.fromEntries(
    Object.entries(cleanParams).filter(([key]) => Object.hasOwn(savedSearchFilters.shape, key)),
  ));
  const copy = messages[locale].savedSearches;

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
      viewer={viewer}
      savedSearchControls={searchRes?.status === 200 && filters.success && (viewer ? (
        <details className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] p-4">
          <summary className="cursor-pointer font-semibold text-[var(--primary)]">{copy.add}</summary>
          <form action={saveSearch.bind(null, locale, filters.data, randomUUID())} className="mt-4 grid gap-4">
            <SavedSearchPreferences locale={locale} />
            <SubmitButton className="w-fit">{copy.add}</SubmitButton>
          </form>
        </details>
      ) : <AppLink href={accountReturnHref} variant="inline">{copy.add}</AppLink>)}
      searchResult={searchResult}
      facetsResult={facetsResult}
    />
  );
}
