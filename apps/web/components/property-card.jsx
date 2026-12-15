import Link from 'next/link';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {MapPinIcon} from '@makani/ui/components/icons';
import {AppLink} from '#components/app-link';
import {formatEgp} from '#lib/seo';

/**
 * @typedef {import('@makani/api-client').SearchProperties200ItemsItem} PropertySummary
 */

/**
 * @param {{
 *   property: PropertySummary,
 *   locale: 'ar' | 'en',
 *   t: ReturnType<typeof import('next-intl').createTranslator>,
 *   decorativeImage?: boolean,
 * }} props
 */
export function PropertyCard({property, locale, t, decorativeImage = false}) {
  const title = locale === 'ar' ? property.titleAr : (property.titleEn || property.titleAr);
  const locationParts = locale === 'ar' ? (property.locationNamesAr || []) : (property.locationNamesEn || []);
  const locationLabel = locationParts.slice(1).join(' • ') || locationParts[0] || '';
  const detailHref = `/${locale}/property/${property.refCode}/${property.slug}`;
  const priceText = formatEgp(property.priceEgp, locale);
  const translate = /** @type {(key: string, values?: Record<string, string | number>) => string} */ (/** @type {unknown} */ (t));
  const periodLabel = property.rentPeriod ? translate(`search.period${property.rentPeriod}`) : null;
  const showMonthlyEq = property.purpose === 'RENT'
    && property.rentPeriod
    && property.rentPeriod !== 'MONTHLY'
    && typeof property.monthlyEquivalentEgp === 'number';

  return (
    <Card className="group flex flex-col overflow-hidden p-0 transition-shadow hover:shadow-[var(--shadow-card)]">
      <Link
        href={detailHref}
        className="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden bg-[var(--pine-900)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset"
      >
        {property.coverUrl ? (
          <img
            src={property.coverUrl}
            alt={decorativeImage ? '' : title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[13px] font-semibold text-white/80">
            {property.refCode}
          </div>
        )}
        <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
          <StatusBadge status={property.purpose === 'SALE' ? 'brand' : 'featured'}>
            {property.purpose === 'SALE' ? t('home.purposeSale') : t('home.purposeRent')}
          </StatusBadge>
          {property.isFeatured && (
            <StatusBadge status="published">{t('search.featuredBadge')}</StatusBadge>
          )}
          {property.isSeasonal && (
            <StatusBadge status="pending">{t('search.seasonalBadge')}</StatusBadge>
          )}
        </div>
        <span className="absolute bottom-2.5 end-2.5 rounded-[var(--radius-sm)] bg-black/70 px-2 py-0.5 font-mono text-[11px] text-white">
          {property.refCode}
        </span>
      </Link>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="font-mono text-[20px] font-bold text-[var(--primary)]">
              {priceText}
              {periodLabel && (
                <span className="ms-1 font-sans text-[13px] font-medium text-[var(--muted-foreground)]">
                  / {periodLabel}
                </span>
              )}
            </div>
          </div>

          {showMonthlyEq && (
            <div className="w-fit rounded-[var(--radius-sm)] bg-[var(--accent)] px-2 py-0.5 text-[12px] font-medium text-[var(--primary)]">
              {translate('search.monthlyEqBadge', {
                amount: new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(property.monthlyEquivalentEgp ?? 0),
              })}
            </div>
          )}

          <AppLink
            href={detailHref}
            variant="cardTitle"
            className="line-clamp-2 text-[16px] leading-snug"
          >
            {title}
          </AppLink>

          <div className="flex items-center gap-1.5 text-[13px] text-[var(--muted-foreground)]">
            <MapPinIcon size={15} className="shrink-0 text-[var(--primary)]" />
            <span className="truncate">{locationLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-[12px] text-[var(--muted-foreground)]">
          <div className="flex flex-wrap items-center gap-3 font-medium text-[var(--foreground)]">
            <span>{property.areaSqm} {t('search.areaUnit')}</span>
            {typeof property.bedrooms === 'number' && (
              <span>{property.bedrooms} {t('search.bedsUnit')}</span>
            )}
            {typeof property.bathrooms === 'number' && (
              <span>{property.bathrooms} {t('search.bathsUnit')}</span>
            )}
          </div>
          <span className="text-[11px] font-semibold text-[var(--primary)]">
            {translate(`search.lister${property.listerType}`)}
          </span>
        </div>
      </div>
    </Card>
  );
}
