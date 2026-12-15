import Link from 'next/link';
import {createTranslator} from 'next-intl';
import messages from '@makani/i18n/messages.json';
import {WebHeader} from '@makani/ui/components/web-header';
import {account} from '../app/[locale]/account/session.mjs';

/**
 * Standard Makani web navigation header synced with the server-verified session.
 * @param {{
 *   locale: 'ar' | 'en',
 *   switchPath?: string,
 *   switchLocaleHref?: string,
 *   activeNav?: 'home' | 'sale' | 'rent' | 'map' | 'account',
 *   viewer?: Awaited<ReturnType<typeof account>> | undefined,
 * }} props
 */
export async function SiteWebHeader({locale, switchPath = '', switchLocaleHref, activeNav, viewer}) {
  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const currentViewer = viewer === undefined ? await account() : viewer;
  const addPropertyPath = `/${locale}/lister/properties/new`;
  const ctaHref = currentViewer
    ? addPropertyPath
    : `/${locale}/account?returnUrl=${encodeURIComponent(addPropertyPath)}`;
  return (
    <WebHeader
      LinkComponent={Link}
      brandName={t('web')}
      brandHref={`/${locale}`}
      locale={locale}
      switchLocaleHref={switchLocaleHref ?? `/${otherLocale}${switchPath}`}
      switchLocaleLabel={t('nav.switchLocale')}
      navItems={[
        {label: t('nav.home'), href: `/${locale}`, active: activeNav === 'home'},
        {label: t('search.navSale'), href: `/${locale}/sale`, active: activeNav === 'sale'},
        {label: t('search.navRent'), href: `/${locale}/rent`, active: activeNav === 'rent'},
        {label: t('search.navMap'), href: `/${locale}/map`, active: activeNav === 'map'},
      ]}
      accountHref={`/${locale}/account`}
      accountLabel={t('identity.account')}
      accountActive={activeNav === 'account'}
      ctaHref={ctaHref}
      ctaLabel={t('nav.addProperty')}
    />
  );
}
