import Link from 'next/link';
import {createTranslator} from 'next-intl';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {WebHeader} from '@makani/ui/components/web-header';
import {PropertyCard} from '#components/property-card';
import {SearchFilters} from '#components/search-filters';
import {buildBreadcrumbJsonLd, serializeJsonLd} from '#lib/seo';

/**
 * Shared discovery/browse results view used by `/[locale]/search` and hierarchical SEO browse routes.
 * @param {{
 *   locale: 'ar' | 'en',
 *   heading: string,
 *   subtitle: string,
 *   basePath: string,
 *   switchLocaleHref: string,
 *   breadcrumbs: Array<{name: string, href: string, url: string}>,
 *   initialFilters: Record<string, string>,
 *   categories: Array<{slug: string, nameAr: string, nameEn: string}>,
 *   searchResult: Partial<import('@makani/api-client').SearchProperties200> & {items: import('@makani/api-client').SearchProperties200ItemsItem[]},
 *   facetsResult: import('@makani/api-client').GetSearchFacets200 | null,
 *   isThinPage?: boolean,
 *   savedSearchControls?: import('react').ReactNode,
 *   sponsors?: import('react').ReactNode,
 * }} props
 */
export function BrowseView({
  locale,
  heading,
  subtitle,
  basePath,
  switchLocaleHref,
  breadcrumbs,
  initialFilters,
  categories,
  searchResult,
  facetsResult,
  isThinPage = false,
  savedSearchControls,
  sponsors,
}) {
  const t = createTranslator({locale, messages: messages[locale]});
  const items = searchResult?.items || [];
  const total = Number(searchResult?.total ?? 0);
  const page = Number(searchResult?.page ?? 1);
  const totalPages = Math.max(1, Number(searchResult?.totalPages ?? 1));
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(breadcrumbs.map(b => ({name: b.name, url: b.url})));

  const filterLabels = {
    filtersTitle: t('search.filtersTitle'),
    queryPlaceholder: t('search.queryPlaceholder'),
    purpose: t('search.purpose'),
    allPurposes: t('search.allPurposes'),
    purposeSale: t('home.purposeSale'),
    purposeRent: t('home.purposeRent'),
    category: t('search.category'),
    allCategories: t('search.allCategories'),
    priceMin: t('search.priceMin'),
    priceMax: t('search.priceMax'),
    furnishing: t('search.furnishing'),
    furnishingFURNISHED: t('search.furnishingFURNISHED'),
    furnishingSEMI_FURNISHED: t('search.furnishingSEMI_FURNISHED'),
    furnishingUNFURNISHED: t('search.furnishingUNFURNISHED'),
    rentPeriod: t('search.rentPeriod'),
    periodDAILY: t('search.periodDAILY'),
    periodWEEKLY: t('search.periodWEEKLY'),
    periodMONTHLY: t('search.periodMONTHLY'),
    periodYEARLY: t('search.periodYEARLY'),
    sort: t('search.sort'),
    sortFeatured: t('search.sortFeatured'),
    sortNewest: t('search.sortNewest'),
    sortPriceAsc: t('search.sortPriceAsc'),
    sortPriceDesc: t('search.sortPriceDesc'),
    sortAreaDesc: t('search.sortAreaDesc'),
    seasonalOnly: t('search.seasonalOnly'),
    resetFilters: t('search.resetFilters'),
    applyFilters: t('search.applyFilters'),
  };

  /** @param {number} targetPage */
  const pageHref = targetPage => {
    const params = new URLSearchParams(initialFilters);
    params.set('page', String(targetPage));
    return `${basePath}?${params.toString()}`;
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{__html: serializeJsonLd(breadcrumbJsonLd)}}
      />

      <WebHeader
        LinkComponent={Link}
        brandName={t('web')}
        brandHref={`/${locale}`}
        locale={locale}
        switchLocaleHref={switchLocaleHref}
        switchLocaleLabel={t('nav.switchLocale')}
        navItems={[
          {label: t('nav.home'), href: `/${locale}`},
          {label: t('search.navSale'), href: `/${locale}/sale`, active: initialFilters.purpose === 'SALE'},
          {label: t('search.navRent'), href: `/${locale}/rent`, active: initialFilters.purpose === 'RENT'},
          {label: t('search.navMap'), href: `/${locale}/map`},
        ]}
        accountHref={`/${locale}/account`}
        accountLabel={t('identity.account')}
        ctaHref={`/${locale}/account`}
        ctaLabel={t('nav.addProperty')}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--muted-foreground)]">
          {breadcrumbs.map((crumb, index) => (
            <span key={crumb.href} className="inline-flex items-center gap-1.5">
              {index > 0 && <span aria-hidden="true">/</span>}
              {index === breadcrumbs.length - 1 ? (
                <span className="font-semibold text-[var(--foreground)]">{crumb.name}</span>
              ) : (
                <Link href={crumb.href} className="hover:text-[var(--primary)]">
                  {crumb.name}
                </Link>
              )}
            </span>
          ))}
        </nav>

        {savedSearchControls}
        {sponsors}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold text-[var(--foreground)]">{heading}</h1>
            <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status="published">{t('search.resultsCount', {count: total})}</StatusBadge>
            <Link href={`/${locale}/map`} className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}>
              {t('search.openMap')}
            </Link>
          </div>
        </header>

        <SearchFilters
          locale={locale}
          basePath={basePath}
          initialFilters={initialFilters}
          categories={categories}
          labels={filterLabels}
        />

        {searchResult?.priceFieldUsed === 'monthlyEquivalentEgp' && (
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--accent)] px-4 py-2.5 text-[13px] text-[var(--primary)]">
            {t('search.monthlyEqNotice')}
          </div>
        )}

        {isThinPage && (
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--muted)] px-4 py-2 text-[12px] text-[var(--muted-foreground)]">
            {t('search.thinPageNotice')}
          </div>
        )}

        {facetsResult && (facetsResult.facets?.districtSlug?.length ?? 0) > 0 && (
          <section className="flex flex-wrap items-center gap-2" aria-label={t('search.facetsTitle')}>
            <span className="text-[12px] font-semibold text-[var(--muted-foreground)]">{t('search.facetsTitle')}:</span>
            {(facetsResult.facets?.districtSlug ?? []).slice(0, 6).map(bucket => (
              <Link
                key={bucket.value}
                href={`/${locale}/search?district=${encodeURIComponent(bucket.value)}`}
                className="rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-[12px] font-medium text-[var(--foreground)] no-underline hover:border-[var(--primary)]"
              >
                {bucket.value} ({bucket.count})
              </Link>
            ))}
          </section>
        )}

        {items.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{t('search.emptyTitle')}</h2>
            <p className="max-w-md text-[14px] text-[var(--muted-foreground)]">{t('search.emptySubtitle')}</p>
            <div className="mt-2 flex gap-3">
              <Link href={`/${locale}/search`} className={buttonClasses({variant: 'primary', size: 'sm', className: 'no-underline'})}>
                {t('search.resetFilters')}
              </Link>
              <Link href={`/${locale}/map`} className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}>
                {t('search.openMap')}
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(property => (
              <PropertyCard key={property.id} property={property} locale={locale} t={t} />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="flex items-center justify-center gap-3 pt-2" aria-label="Pagination">
            {page > 1 && (
              <Link href={pageHref(page - 1)} className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}>
                {t('search.prevPage')}
              </Link>
            )}
            <span className="text-[13px] font-medium text-[var(--muted-foreground)]">
              {t('search.pageOf', {page, total: totalPages})}
            </span>
            {page < totalPages && (
              <Link href={pageHref(page + 1)} className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}>
                {t('search.nextPage')}
              </Link>
            )}
          </nav>
        )}
      </main>
    </div>
  );
}
