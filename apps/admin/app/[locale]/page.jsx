import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {createTranslator} from 'next-intl';
import {getCategories, getGovernorates, getHealth, getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import commerceCopy from '@makani/i18n/commerce.json';
import {AdminShell} from '@makani/ui/components/admin-shell';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {LayersIcon, MapPinIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {staffOptions} from './commerce/session.mjs';

const apiBaseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';

/** @param {{params: Promise<{locale: string}>}} props */
export default async function Page({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const staff = await staffOptions();
  const profile = staff.headers.has('authorization') ? await getMe(staff).catch(() => null) : null;
  if (profile?.status !== 200 || !['ADMIN', 'MODERATOR'].includes(profile.data.role)) {
    redirect(`/${locale}/commerce`);
  }

  const t = createTranslator({locale, messages: messages[locale]});
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const [healthRes, governoratesRes, categoriesRes] = await Promise.all([
    getHealth({...staff, baseUrl: apiBaseUrl}).catch(() => null),
    getGovernorates({...staff, baseUrl: apiBaseUrl}).catch(() => null),
    getCategories({...staff, baseUrl: apiBaseUrl}).catch(() => null),
  ]);

  const apiHealthy = healthRes?.status === 200;
  const governorates = governoratesRes?.status === 200 && Array.isArray(governoratesRes.data)
    ? governoratesRes.data
    : [];
  const categories = categoriesRes?.status === 200 && Array.isArray(categoriesRes.data)
    ? categoriesRes.data
    : [];

  return (
    <AdminShell
      LinkComponent={Link}
      brandTitle={t('admin')}
      brandSubtitle={t('adminUi.subtitle')}
      brandHref={`/${locale}`}
      switchLocaleHref={`/${otherLocale}`}
      switchLocaleLabel={t('nav.switchLocale')}
      securityBadge={t('adminUi.securityBadge')}
      statusBadge={t('adminUi.statusLive')}
      navItems={[
        {label: commerceCopy[locale].packages, href: '/'+locale+'/commerce'},
        {label: t('adminUi.navOverview'), href: `/${locale}`, active: true},
        {label: t('locationAdmin.title'), href: `/${locale}/locations`, badge: String(governorates.length || 27)},
      ]}
    >
      <div className="grid gap-6">
        <section className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)]">
          <div className="grid gap-1.5">
            <h1 className="text-[28px] font-bold leading-[1.3] text-[var(--foreground)]">{t('admin')}</h1>
            <p className="text-[15px] font-semibold text-[var(--primary)]">{t('adminUi.overviewTitle')}</p>
            <p className="max-w-2xl text-[14px] text-[var(--muted-foreground)]">{t('adminUi.overviewSubtitle')}</p>
          </div>
          <Link
            href={`/${locale}/locations`}
            className={buttonClasses({variant: 'primary', size: 'lg', className: 'no-underline'})}
          >
            <MapPinIcon size={18} />
            <span>{t('adminUi.openLocationsCta')}</span>
          </Link>
        </section>

        {/* KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="grid gap-2 p-5">
            <span className="text-[13px] font-medium text-[var(--muted-foreground)]">{t('adminUi.kpiGovernorates')}</span>
            <span className="font-mono text-[28px] font-bold text-[var(--foreground)]">{governorates.length}</span>
          </Card>
          <Card className="grid gap-2 p-5">
            <span className="text-[13px] font-medium text-[var(--muted-foreground)]">{t('adminUi.kpiCategories')}</span>
            <span className="font-mono text-[28px] font-bold text-[var(--foreground)]">{categories.length}</span>
          </Card>
          <Card className="grid gap-2 p-5">
            <span className="text-[13px] font-medium text-[var(--muted-foreground)]">{t('adminUi.kpiApiHealth')}</span>
            <div>
              <StatusBadge status={apiHealthy ? 'published' : 'rejected'}>
                {apiHealthy ? t('adminUi.healthOk') : t('adminUi.healthOffline')}
              </StatusBadge>
            </div>
          </Card>
          <Card className="grid gap-2 p-5">
            <span className="text-[13px] font-medium text-[var(--muted-foreground)]">{t('adminUi.kpiLevels')}</span>
            <div className="flex items-center gap-2 text-[20px] font-bold text-[var(--primary)]">
              <LayersIcon size={20} />
              <span>{t('adminUi.levelsValue')}</span>
            </div>
            <span className="text-[12px] text-[var(--muted-foreground)]">{t('adminUi.levelsHint')}</span>
          </Card>
        </section>

        {/* Live Governorates Snapshot */}
        <Card className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{t('adminUi.treeTitle')}</h2>
              <p className="text-[13px] text-[var(--muted-foreground)]">{t('adminUi.treeSubtitle')}</p>
            </div>
            <StatusBadge status="brand">{governorates.length}</StatusBadge>
          </div>

          {governorates.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-[14px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--background)] text-[12px] font-semibold text-[var(--muted-foreground)]">
                    <th className="px-3.5 py-2.5 text-start">{t('adminUi.colId')}</th>
                    <th className="px-3.5 py-2.5 text-start">{t('adminUi.colNameAr')}</th>
                    <th className="px-3.5 py-2.5 text-start">{t('adminUi.colNameEn')}</th>
                    <th className="px-3.5 py-2.5 text-start">{t('adminUi.colSlug')}</th>
                  </tr>
                </thead>
                <tbody>
                  {governorates.slice(0, 10).map(gov => (
                    <tr key={gov.id} className="border-b border-[var(--border)]/70 last:border-b-0">
                      <td className="px-3.5 py-2.5 font-mono text-[13px] text-[var(--muted-foreground)]">{gov.id}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-[var(--foreground)]">{gov.nameAr}</td>
                      <td className="px-3.5 py-2.5 text-start text-[var(--foreground)]"><span dir="ltr" className="inline-block">{gov.nameEn}</span></td>
                      <td className="px-3.5 py-2.5 text-start font-mono text-[12px] text-[var(--primary)]"><span dir="ltr" className="inline-block">{gov.slug}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[14px] text-[var(--muted-foreground)]">{t('home.emptyData')}</p>
          )}
        </Card>
      </div>
    </AdminShell>
  );
}
