import Link from 'next/link';
import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getSearchPropertyDetail} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {MapPinIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {WebHeader} from '@makani/ui/components/web-header';
import {PrivacyCircleMapClient} from '#components/privacy-circle-map-client';
import {PropertyCard} from '#components/property-card';
import {
  apiBaseUrl,
  buildAlternates,
  buildBreadcrumbJsonLd,
  buildRealEstateListingJsonLd,
  buildRobots,
  formatEgp,
  getSiteUrl,
} from '#lib/seo';

export const revalidate = 300;

/** @param {{params: Promise<{locale: string, ref: string, slug?: string[]}>}} props */
export async function generateMetadata({params}) {
  const {locale, ref} = await params;
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  const res = await getSearchPropertyDetail(ref, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null);
  if (!res || res.status !== 200 || !res.data?.property) {
    return {
      title: `${t('property.goneTitle')} | ${t('web')}`,
      robots: buildRobots({noindex: true}),
    };
  }
  const prop = res.data.property;
  const title = safeLocale === 'ar' ? prop.titleAr : (prop.titleEn || prop.titleAr);
  const path = `/property/${prop.refCode}/${prop.slug}`;
  const ogUrl = `${getSiteUrl()}/api/og?ref=${encodeURIComponent(prop.refCode)}&title=${encodeURIComponent(title)}&price=${prop.priceEgp}`;

  return {
    title: `${title} | ${t('web')}`,
    description: safeLocale === 'ar' ? (prop.descriptionAr || title) : (prop.descriptionEn || title),
    alternates: buildAlternates(safeLocale, path),
    robots: buildRobots({noindex: res.data.status !== 'PUBLISHED'}),
    openGraph: {
      title,
      images: [{url: ogUrl, width: 1200, height: 630}],
    },
  };
}

/** @param {{params: Promise<{locale: string, ref: string, slug?: string[]}>}} props */
export default async function PropertyDetailPage({params}) {
  const {locale, ref} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const res = await getSearchPropertyDetail(ref, {baseUrl: apiBaseUrl, cache: 'no-store'}).catch(() => null);
  if (!res || res.status === 404) notFound();

  if (res.status !== 200 || !res.data?.property) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--background)]">
        <WebHeader
          LinkComponent={Link}
          brandName={t('web')}
          brandHref={`/${locale}`}
          locale={locale}
          switchLocaleHref={`/${otherLocale}/property/${ref}`}
          switchLocaleLabel={t('nav.switchLocale')}
          navItems={[
            {label: t('nav.home'), href: `/${locale}`},
            {label: t('search.navSale'), href: `/${locale}/sale`},
            {label: t('search.navRent'), href: `/${locale}/rent`},
            {label: t('search.navMap'), href: `/${locale}/map`},
          ]}
          accountHref={`/${locale}/account`}
          accountLabel={t('identity.account')}
          ctaHref={`/${locale}/account`}
          ctaLabel={t('nav.addProperty')}
        />
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
          <StatusBadge status="sold">410 Gone</StatusBadge>
          <h1 className="text-[28px] font-bold text-[var(--foreground)]">{t('property.goneTitle')}</h1>
          <p className="text-[15px] text-[var(--muted-foreground)]">{t('property.goneDesc')}</p>
          <Link href={`/${locale}/search`} className={buttonClasses({variant: 'primary', size: 'md', className: 'no-underline'})}>
            {t('property.backToSearch')}
          </Link>
        </main>
      </div>
    );
  }

  const {property, status, similar} = res.data;
  const title = locale === 'ar' ? property.titleAr : (property.titleEn || property.titleAr);
  const description = locale === 'ar'
    ? (property.descriptionAr || property.titleAr)
    : (property.descriptionEn || property.descriptionAr || title);
  const locationNames = locale === 'ar' ? (property.locationNamesAr || []) : (property.locationNamesEn || []);
  const site = getSiteUrl();
  const canonicalPath = `/property/${property.refCode}/${property.slug}`;
  const canonicalUrl = `${site}/${locale}${canonicalPath}`;
  const purposeSlug = property.purpose === 'RENT' ? 'rent' : 'sale';
  const purposeLabel = property.purpose === 'RENT' ? t('search.navRent') : t('search.navSale');

  const listingJsonLd = buildRealEstateListingJsonLd(property, locale, canonicalUrl);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    {name: t('search.breadcrumbHome'), url: `${site}/${locale}`},
    {name: purposeLabel, url: `${site}/${locale}/${purposeSlug}`},
    {name: property.categorySlug, url: `${site}/${locale}/${purposeSlug}/${property.categorySlug}`},
    {name: title, url: canonicalUrl},
  ]);

  const gallery = property.galleryUrls?.length > 0
    ? property.galleryUrls
    : (property.coverUrl ? [property.coverUrl] : []);

  const periodLabel = property.rentPeriod
    ? /** @type {any} */ (t)(`search.period${property.rentPeriod}`)
    : null;
  const showMonthlyEq = property.purpose === 'RENT'
    && property.rentPeriod
    && property.rentPeriod !== 'MONTHLY'
    && typeof property.monthlyEquivalentEgp === 'number';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(listingJsonLd)}} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(breadcrumbJsonLd)}} />

      <WebHeader
        LinkComponent={Link}
        brandName={t('web')}
        brandHref={`/${locale}`}
        locale={locale}
        switchLocaleHref={`/${otherLocale}${canonicalPath}`}
        switchLocaleLabel={t('nav.switchLocale')}
        navItems={[
          {label: t('nav.home'), href: `/${locale}`},
          {label: t('search.navSale'), href: `/${locale}/sale`},
          {label: t('search.navRent'), href: `/${locale}/rent`},
          {label: t('search.navMap'), href: `/${locale}/map`},
        ]}
        accountHref={`/${locale}/account`}
        accountLabel={t('identity.account')}
        ctaHref={`/${locale}/account`}
        ctaLabel={t('nav.addProperty')}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-10">
        {status === 'SOLD' && (
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--gold-100)] px-4 py-3 text-[14px] font-semibold text-[var(--gold-700)]">
            {t('property.soldBanner')}
          </div>
        )}
        {status === 'RENTED' && (
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--gold-100)] px-4 py-3 text-[14px] font-semibold text-[var(--gold-700)]">
            {t('property.rentedBanner')}
          </div>
        )}

        {/* Bento Gallery */}
        {gallery.length > 0 && (
          <section className="grid gap-3 md:grid-cols-3">
            <div className="overflow-hidden rounded-[var(--radius-xl)] bg-[var(--pine-900)] md:col-span-2">
              <img src={gallery[0]} alt={title} className="h-72 w-full object-cover sm:h-96" />
            </div>
            <div className="grid gap-3">
              {(gallery.slice(1, 3).length > 0 ? gallery.slice(1, 3) : [gallery[0]]).map((/** @type {string} */ img, /** @type {number} */ i) => (
                <div key={`${img}-${i}`} className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--pine-900)]">
                  <img src={img} alt={`${title} ${i + 2}`} loading="lazy" className="h-44 w-full object-cover" />
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-8 lg:grid-cols-[1.5fr_0.85fr]">
          <div className="flex flex-col gap-6">
            <header className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={property.purpose === 'SALE' ? 'brand' : 'featured'}>
                  {property.purpose === 'SALE' ? t('home.purposeSale') : t('home.purposeRent')}
                </StatusBadge>
                <span className="rounded-[var(--radius-sm)] bg-[var(--muted)] px-2.5 py-0.5 font-mono text-[12px] text-[var(--muted-foreground)]">
                  {t('property.refCode')}: {property.refCode}
                </span>
                {property.isVerifiedLister && (
                  <StatusBadge status="published">{t('search.verifiedLister')}</StatusBadge>
                )}
              </div>

              <h1 className="text-[28px] font-bold leading-snug text-[var(--foreground)] sm:text-[32px]">
                {title}
              </h1>

              <div className="flex items-center gap-2 text-[14px] text-[var(--muted-foreground)]">
                <MapPinIcon size={16} className="text-[var(--primary)]" />
                <span>{locationNames.join(' • ')}</span>
              </div>
            </header>

            <Card className="grid gap-4 p-5 sm:grid-cols-4">
              <div>
                <div className="text-[12px] text-[var(--muted-foreground)]">{t('search.areaUnit')}</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[var(--foreground)]">{property.areaSqm}</div>
              </div>
              {typeof property.bedrooms === 'number' && (
                <div>
                  <div className="text-[12px] text-[var(--muted-foreground)]">{t('search.beds')}</div>
                  <div className="mt-1 font-mono text-[18px] font-bold text-[var(--foreground)]">{property.bedrooms}</div>
                </div>
              )}
              {typeof property.bathrooms === 'number' && (
                <div>
                  <div className="text-[12px] text-[var(--muted-foreground)]">{t('search.bathsUnit')}</div>
                  <div className="mt-1 font-mono text-[18px] font-bold text-[var(--foreground)]">{property.bathrooms}</div>
                </div>
              )}
              <div>
                <div className="text-[12px] text-[var(--muted-foreground)]">{t('property.pricePerSqm')}</div>
                <div className="mt-1 font-mono text-[16px] font-bold text-[var(--foreground)]">
                  {formatEgp(property.pricePerSqm, locale)}
                </div>
              </div>
            </Card>

            <Card className="flex flex-col gap-3 p-5">
              <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{t('property.descriptionTitle')}</h2>
              <p className="text-[15px] leading-relaxed text-[var(--muted-foreground)]">{description}</p>
            </Card>

            {property.geo && (
              <Card className="flex flex-col gap-3 p-5">
                <div className="flex items-center gap-2">
                  <ShieldCheckIcon size={18} className="text-[var(--primary)]" />
                  <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{t('property.locationPrivacyTitle')}</h2>
                </div>
                <p className="text-[13px] text-[var(--muted-foreground)]">{t('property.locationPrivacyDesc')}</p>
                <PrivacyCircleMapClient lat={property.geo.lat} lng={property.geo.lng} />
              </Card>
            )}
          </div>

          <aside className="flex flex-col gap-4">
            <Card className="sticky top-6 flex flex-col gap-4 p-6 shadow-[var(--shadow-card)]">
              <div className="font-mono text-[28px] font-bold text-[var(--primary)]">
                {formatEgp(property.priceEgp, locale)}
                {periodLabel && (
                  <span className="ms-1 font-sans text-[14px] font-medium text-[var(--muted-foreground)]">
                    / {periodLabel}
                  </span>
                )}
              </div>

              {showMonthlyEq && (
                <div className="w-fit rounded-[var(--radius-sm)] bg-[var(--accent)] px-2.5 py-1 text-[13px] font-medium text-[var(--primary)]">
                  {t('search.monthlyEqBadge', {
                    amount: new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(property.monthlyEquivalentEgp ?? 0),
                  })}
                </div>
              )}

              <div className="border-t border-[var(--border)] pt-4">
                <h2 className="text-[16px] font-semibold text-[var(--foreground)]">{t('property.contactCardTitle')}</h2>
                <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">{t('property.contactCardDesc')}</p>
              </div>

              <Link
                href={`/${locale}/account`}
                className={buttonClasses({variant: 'primary', size: 'lg', className: 'w-full justify-center no-underline'})}
              >
                {t('property.contactCta')}
              </Link>
            </Card>
          </aside>
        </div>

        {Array.isArray(similar) && similar.length > 0 && (
          <section className="grid gap-4 border-t border-[var(--border)] pt-6">
            <h2 className="text-[22px] font-semibold text-[var(--foreground)]">{t('property.similarTitle')}</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((/** @type {Record<string, any>} */ item) => (
                <PropertyCard key={item.id} property={item} locale={locale} t={t} />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
