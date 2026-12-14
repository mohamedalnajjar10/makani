import Link from 'next/link';
import {createTranslator} from 'next-intl';
import messages from '@makani/i18n/messages.json';
import {WebHeader} from '@makani/ui/components/web-header';

/**
 * Standard Makani web navigation header for authenticated and sub-section routes.
 * @param {{locale: 'ar' | 'en', switchPath: string}} props
 */
export function SiteWebHeader({locale, switchPath}) {
  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  return (
    <WebHeader
      LinkComponent={Link}
      brandName={t('web')}
      brandHref={`/${locale}`}
      locale={locale}
      switchLocaleHref={`/${otherLocale}${switchPath}`}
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
  );
}
