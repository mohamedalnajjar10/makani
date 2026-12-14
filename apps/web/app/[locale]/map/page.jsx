import Link from 'next/link';
import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getSearchMapClusters, searchProperties} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {WebHeader} from '@makani/ui/components/web-header';
import {MapExplorerClient} from '#components/map-explorer-client';
import {apiBaseUrl, buildAlternates, buildRobots} from '#lib/seo';
import {forwardedHeaders} from '../account/session.mjs';

const DEFAULT_BBOX = '28.5,29.5,32.2,31.4';

/** @param {{params: Promise<{locale: string}>}} props */
export async function generateMetadata({params}) {
  const {locale} = await params;
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const t = createTranslator({locale: safeLocale, messages: messages[safeLocale]});
  return {
    title: `${t('search.mapTitle')} | ${t('web')}`,
    alternates: buildAlternates(safeLocale, '/map'),
    robots: buildRobots(),
  };
}

/** @param {{params: Promise<{locale: string}>}} props */
export default async function MapPage({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const reqHeaders = await forwardedHeaders();
  const [clustersRes, propsRes] = await Promise.all([
    getSearchMapClusters({bbox: DEFAULT_BBOX, zoom: '10'}, {baseUrl: apiBaseUrl, cache: 'no-store', headers: reqHeaders}).catch(() => null),
    searchProperties({bbox: DEFAULT_BBOX, limit: '20'}, {baseUrl: apiBaseUrl, cache: 'no-store', headers: reqHeaders}).catch(() => null),
  ]);

  const initialClusters = clustersRes?.status === 200 ? (clustersRes.data?.clusters || []) : [];
  const initialProperties = propsRes?.status === 200 ? (propsRes.data?.items || []) : [];
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL || '';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <WebHeader
        LinkComponent={Link}
        brandName={t('web')}
        brandHref={`/${locale}`}
        locale={locale}
        switchLocaleHref={`/${otherLocale}/map`}
        switchLocaleLabel={t('nav.switchLocale')}
        navItems={[
          {label: t('nav.home'), href: `/${locale}`},
          {label: t('search.navSale'), href: `/${locale}/sale`},
          {label: t('search.navRent'), href: `/${locale}/rent`},
          {label: t('search.navMap'), href: `/${locale}/map`, active: true},
        ]}
        accountHref={`/${locale}/account`}
        accountLabel={t('identity.account')}
        ctaHref={`/${locale}/account`}
        ctaLabel={t('nav.addProperty')}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-10">
        <header>
          <h1 className="text-[28px] font-bold text-[var(--foreground)]">{t('search.mapTitle')}</h1>
          <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">{t('search.mapSubtitle')}</p>
        </header>

        <MapExplorerClient
          locale={locale}
          apiUrl={publicApiUrl}
          initialClusters={initialClusters}
          initialProperties={initialProperties}
          labels={{
            allPurposes: t('search.allPurposes'),
            purposeRent: t('home.purposeRent'),
            purposeSale: t('home.purposeSale'),
            searchThisArea: t('search.searchThisArea'),
            mapPrivacyNote: t('search.mapPrivacyNote'),
            showList: t('search.showList'),
            showMap: t('search.showMap'),
            clustersCount: String(t.raw('search.clustersCount')),
            emptyTitle: t('search.emptyTitle'),
            errorMessage: t('identity.error'),
          }}
        />
      </main>
    </div>
  );
}
