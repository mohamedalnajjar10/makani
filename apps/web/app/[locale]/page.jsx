import Link from 'next/link';
import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getGovernorates, listPublicSponsors, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {BuildingIcon, HomeIcon, MapPinIcon, PhoneIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {WebHeader} from '@makani/ui/components/web-header';
import {PropertyCard} from '#components/property-card';
import {QuickSearchBar} from '#components/quick-search-bar';
import {SponsorCards} from './sponsors/cards.jsx';
import {apiBaseUrl, buildAlternates, buildRobots} from '#lib/seo';

export const revalidate = 300;

/** @param {{params: Promise<{locale: string}>}} props */
export async function generateMetadata({params}) {
  const {locale} = await params;
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  return {
    title: `${t('web')} — ${t('home.tagline')}`,
    description: t('home.description'),
    alternates: buildAlternates(safeLocale, ''),
    robots: buildRobots(),
  };
}

/** @param {{params: Promise<{locale: string}>}} props */
export default async function Page({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const [governoratesRes, categoriesRes, featuredRes, sponsorRes] = await Promise.all([
    getGovernorates({baseUrl: apiBaseUrl}).catch(() => null),
    getCategories({baseUrl: apiBaseUrl}).catch(() => null),
    searchProperties({sort: 'featured', limit: '6'}, {baseUrl: apiBaseUrl}).catch(() => null),
    listPublicSponsors(undefined,{baseUrl:apiBaseUrl,cache:'no-store'}).catch(()=>null),
  ]);

  const governorates = governoratesRes?.status === 200 && Array.isArray(governoratesRes.data)
    ? governoratesRes.data
    : [];
  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data)
    ? categoriesRes.data
    : [];
  const featuredProperties = featuredRes?.status === 200 && Array.isArray(featuredRes.data?.items)
    ? featuredRes.data.items
    : [];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <WebHeader
        LinkComponent={Link}
        brandName={t('web')}
        brandHref={`/${locale}`}
        locale={locale}
        switchLocaleHref={`/${otherLocale}`}
        switchLocaleLabel={t('nav.switchLocale')}
        navItems={[
          {label: t('nav.home'), href: `/${locale}`, active: true},
          {label: t('search.navSale'), href: `/${locale}/sale`},
          {label: t('search.navRent'), href: `/${locale}/rent`},
          {label: t('search.navMap'), href: `/${locale}/map`},
        ]}
        accountHref={`/${locale}/account`}
        accountLabel={t('identity.account')}
        ctaHref={`/${locale}/account`}
        ctaLabel={t('nav.addProperty')}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-4 py-8 sm:px-6 lg:px-10">
        {/* Hero Banner — Figma Pine 900 (#193831) */}
        <section className="relative overflow-hidden rounded-[var(--radius-xl)] bg-[var(--pine-900)] px-6 py-10 text-white shadow-[var(--shadow-floating)] sm:px-10 sm:py-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -end-20 -top-24 h-72 w-72 rounded-full bg-[var(--pine-800)]/60 blur-3xl"
          />
          <div className="relative grid gap-8 lg:grid-cols-[1.35fr_0.65fr] lg:items-center">
            <div className="flex flex-col items-start gap-4">
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--gold-100)] px-3.5 py-1 text-[12px] font-semibold text-[var(--gold-700)]">
                <ShieldCheckIcon size={15} />
                <span>{t('home.eyebrow')}</span>
              </span>

              <h1 className="text-[36px] font-bold leading-[1.25] tracking-tight text-white sm:text-[42px]">
                {t('web')}
              </h1>

              <p className="max-w-2xl text-[20px] font-semibold leading-[1.45] text-[var(--pine-100)]">
                {t('home.tagline')}
              </p>

              <p className="max-w-2xl text-[15px] leading-[1.65] text-white/80">
                {t('home.description')}
              </p>

              <QuickSearchBar
                locale={locale}
                categories={categories}
                labels={{
                  purposeRent: t('home.purposeRent'),
                  purposeSale: t('home.purposeSale'),
                  openMap: t('search.openMap'),
                  queryPlaceholder: t('search.queryPlaceholder'),
                  allCategories: t('search.allCategories'),
                  searchButton: t('search.searchButton'),
                }}
              />

              <div className="mt-1 flex flex-wrap items-center gap-3">
                <Link
                  href={`/${locale}/account`}
                  className={buttonClasses({
                    variant: 'outline',
                    size: 'md',
                    className: 'border-white/25 bg-white/10 text-white hover:bg-white/20 no-underline',
                  })}
                >
                  {t('home.primaryCta')}
                </Link>
                <Link
                  href={`/${locale}/rent/apartments/cairo/new-cairo/fifth-settlement`}
                  className={buttonClasses({
                    variant: 'outline',
                    size: 'md',
                    className: 'border-white/25 bg-white/10 text-white hover:bg-white/20 no-underline',
                  })}
                >
                  {t('home.secondaryCta')}
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="rounded-[var(--radius-lg)] border border-white/15 bg-[var(--pine-800)]/65 p-4">
                <div className="font-mono text-[28px] font-bold text-[var(--gold-300)]">
                  {governorates.length || 27}
                </div>
                <div className="mt-1 text-[13px] font-medium text-[var(--pine-100)]">
                  {t('home.statGovernorates')}
                </div>
              </div>
              <div className="rounded-[var(--radius-lg)] border border-white/15 bg-[var(--pine-800)]/65 p-4">
                <div className="font-mono text-[28px] font-bold text-[var(--gold-300)]">
                  {categories.length || 11}
                </div>
                <div className="mt-1 text-[13px] font-medium text-[var(--pine-100)]">
                  {t('home.statCategories')}
                </div>
              </div>
              <div className="rounded-[var(--radius-lg)] border border-white/15 bg-[var(--pine-950)]/50 p-4">
                <div dir="ltr" className="w-fit font-mono text-[20px] font-bold text-white">+20 OTP</div>
                <div className="mt-1 text-[13px] text-[var(--pine-100)]">{t('home.statAuth')}</div>
              </div>
              <div className="rounded-[var(--radius-lg)] border border-white/15 bg-[var(--pine-950)]/50 p-4">
                <div dir="ltr" className="w-fit font-mono text-[20px] font-bold text-white">0% EGP</div>
                <div className="mt-1 text-[13px] text-[var(--pine-100)]">{t('home.statPayments')}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Featured Properties */}
        {featuredProperties.length > 0 && (
          <section id="featured" className="grid gap-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[24px] font-semibold text-[var(--foreground)]">{t('search.featuredTitle')}</h2>
                <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">{t('search.featuredSubtitle')}</p>
              </div>
              <Link href={`/${locale}/search`} className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}>
                {t('search.navSearch')}
              </Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featuredProperties.map((/** @type {Record<string, any>} */ property) => (
                <PropertyCard key={property.id} property={property} locale={locale} t={t} />
              ))}
            </div>
          </section>
        )}

        {/* Live Property Categories */}
        {sponsorRes?.status===200&&<SponsorCards locale={locale} slots={sponsorRes.data} />}
        <section id="categories" className="grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[24px] font-semibold text-[var(--foreground)]">{t('home.categoriesTitle')}</h2>
              <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">{t('home.categoriesSubtitle')}</p>
            </div>
            <StatusBadge status="published">{categories.length || 0} {t('home.statCategories')}</StatusBadge>
          </div>

          {categories.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map(category => (
                <Card key={category.id} className="flex flex-col justify-between gap-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent)] text-[var(--primary)]">
                        {category.groupId === 2 ? <BuildingIcon size={20} /> : <HomeIcon size={20} />}
                      </span>
                      <div>
                        <div className="text-[16px] font-semibold text-[var(--foreground)]">
                          {locale === 'ar' ? category.nameAr : category.nameEn}
                        </div>
                        <div className="font-mono text-[12px] text-[var(--muted-foreground)]">{category.slug}</div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {category.allowedPurposes?.includes('SALE') && (
                      <Link href={`/${locale}/sale/${category.slug}`} className="no-underline">
                        <StatusBadge status="brand">{t('home.purposeSale')}</StatusBadge>
                      </Link>
                    )}
                    {category.allowedPurposes?.includes('RENT') && (
                      <Link href={`/${locale}/rent/${category.slug}`} className="no-underline">
                        <StatusBadge status="featured">{t('home.purposeRent')}</StatusBadge>
                      </Link>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="p-6 text-[14px] text-[var(--muted-foreground)]">{t('home.emptyData')}</Card>
          )}
        </section>

        {/* Live Egyptian Governorates */}
        <section id="governorates" className="grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[24px] font-semibold text-[var(--foreground)]">{t('home.governoratesTitle')}</h2>
              <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">{t('home.governoratesSubtitle')}</p>
            </div>
            <StatusBadge status="brand">{governorates.length || 0} {t('home.statGovernorates')}</StatusBadge>
          </div>

          {governorates.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {governorates.map(gov => (
                <Link
                  key={gov.id}
                  href={`/${locale}/sale/apartments/${gov.slug}`}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 no-underline shadow-[var(--shadow-subtle)] transition-colors hover:border-[var(--primary)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <MapPinIcon size={18} className="text-[var(--primary)]" />
                    <span className="truncate text-[14px] font-semibold text-[var(--foreground)]">
                      {locale === 'ar' ? gov.nameAr : gov.nameEn}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                    {gov.slug}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="p-6 text-[14px] text-[var(--muted-foreground)]">{t('home.emptyData')}</Card>
          )}
        </section>

        {/* Trust Pillars */}
        <section className="grid gap-4 border-t border-[var(--border)] pt-6 md:grid-cols-3">
          <Card className="p-5">
            <ShieldCheckIcon size={20} className="text-[var(--primary)]" />
            <h3 className="mt-3 text-[16px] font-semibold text-[var(--foreground)]">{t('home.trustPrivacyTitle')}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">{t('home.trustPrivacyDesc')}</p>
          </Card>
          <Card className="p-5">
            <PhoneIcon size={20} className="text-[var(--primary)]" />
            <h3 className="mt-3 text-[16px] font-semibold text-[var(--foreground)]">{t('home.trustOtpTitle')}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">{t('home.trustOtpDesc')}</p>
          </Card>
          <Card className="p-5">
            <BuildingIcon size={20} className="text-[var(--primary)]" />
            <h3 className="mt-3 text-[16px] font-semibold text-[var(--foreground)]">{t('home.trustPricingTitle')}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">{t('home.trustPricingDesc')}</p>
          </Card>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--card)] px-4 py-5 text-center text-[12px] text-[var(--muted-foreground)]">
        {t('home.footerNote')}
      </footer>
    </div>
  );
}
