import {cookies} from 'next/headers';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getGovernorates, getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {AdminShell} from '@makani/ui/components/admin-shell';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {LocationForm} from './form.jsx';

/** @param {{params: Promise<{locale: string}>}} props */
export default async function Locations({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const dict = messages[locale];
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const token = (await cookies()).get('makani_admin_access')?.value;
  const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';

  const [profile, governoratesRes] = await Promise.all([
    token ? getMe({baseUrl, cache: 'no-store', headers: {authorization: `Bearer ${token}`}}).catch(() => null) : null,
    getGovernorates({baseUrl, cache: 'no-store'}).catch(() => null),
  ]);

  const authorized = profile?.status === 200 && profile.data.role === 'ADMIN';
  const governorates = governoratesRes?.status === 200 && Array.isArray(governoratesRes.data)
    ? governoratesRes.data
    : [];

  return (
    <AdminShell
      LinkComponent={Link}
      brandTitle={dict.admin}
      brandSubtitle={dict.adminUi.subtitle}
      brandHref={`/${locale}`}
      switchLocaleHref={`/${otherLocale}/locations`}
      switchLocaleLabel={dict.nav.switchLocale}
      securityBadge={dict.adminUi.securityBadge}
      statusBadge={authorized ? dict.adminUi.authorizedBadge : dict.adminUi.statusLive}
      navItems={[
        {label: dict.adminUi.navOverview, href: `/${locale}`},
        {label: dict.locationAdmin.title, href: `/${locale}/locations`, active: true, badge: String(governorates.length || 27)},
      ]}
    >
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold text-[var(--foreground)]">{dict.locationAdmin.title}</h1>
            <p className="mt-1 text-[14px] text-[var(--muted-foreground)]">
              {authorized ? dict.adminUi.editorDesc : dict.adminUi.authRequiredDesc}
            </p>
          </div>
          <StatusBadge status={authorized ? 'published' : 'pending'}>
            {authorized ? dict.adminUi.authorizedBadge : dict.adminUi.authRequiredTitle}
          </StatusBadge>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
          <LocationForm key={String(authorized)} locale={locale} authorized={authorized} />

          <Card className="grid gap-4">
            <div>
              <h2 className="text-[17px] font-semibold text-[var(--foreground)]">{dict.adminUi.treeTitle}</h2>
              <p className="text-[12px] text-[var(--muted-foreground)]">{dict.adminUi.levelsHint}</p>
            </div>
            {governorates.length > 0 ? (
              <div className="max-h-[540px] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                <table className="w-full border-collapse text-start text-[13px]">
                  <thead className="sticky top-0 bg-[var(--background)]">
                    <tr className="border-b border-[var(--border)] text-[11px] font-semibold text-[var(--muted-foreground)]">
                      <th className="px-3 py-2 text-start">{dict.adminUi.colId}</th>
                      <th className="px-3 py-2 text-start">{dict.adminUi.colNameAr}</th>
                      <th className="px-3 py-2 text-start">{dict.adminUi.colSlug}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {governorates.map(gov => (
                      <tr key={gov.id} className="border-b border-[var(--border)]/60 last:border-b-0">
                        <td className="px-3 py-2 font-mono text-[12px] text-[var(--muted-foreground)]">{gov.id}</td>
                        <td className="px-3 py-2 font-medium text-[var(--foreground)]">
                          {locale === 'ar' ? gov.nameAr : gov.nameEn}
                        </td>
                        <td className="px-3 py-2 text-start font-mono text-[11px] text-[var(--primary)]"><span dir="ltr" className="inline-block">{gov.slug}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[13px] text-[var(--muted-foreground)]">{dict.home.emptyData}</p>
            )}
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
