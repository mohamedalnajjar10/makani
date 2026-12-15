import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {getAdminFactorStatus, getCities, getCompounds, getDistricts, getGovernorates, getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {AdminEmptyState, AdminPageHeader} from '../../../components/admin-ui.jsx';
import {LocationForm} from './form.jsx';
import {Curation} from './curation.jsx';
import {staffOptions} from '../commerce/session.mjs';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{gov?: string, city?: string, error?: string, done?: string, conflict?: string}>}} props */
export default async function Locations({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const dict = messages[locale];
  const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';

  const staff = await staffOptions();
  const factor = staff.headers.has('authorization') ? await getAdminFactorStatus(staff).catch(() => null) : null;
  const staffVerified = factor?.status === 200 && (!factor.data.required || Boolean(factor.data.verifiedUntil));
  if (!staff.headers.has('authorization') || !staffVerified) redirect(`/${locale}/commerce`);
  const [profile, governoratesRes] = await Promise.all([
    getMe(staff).catch(() => null),
    getGovernorates({...staff, baseUrl}).catch(() => null),
  ]);

  const authorized = profile?.status === 200 && profile.data.role === 'ADMIN';
  if (!authorized) redirect(`/${locale}/commerce`);
  const governorates = governoratesRes?.status === 200 && Array.isArray(governoratesRes.data)
    ? governoratesRes.data
    : [];

  const query = await searchParams;
  const governorate = governorates.find(row => row.slug === query.gov);
  const cities = governorate ? await getCities(governorate.slug, {baseUrl}).catch(() => null) : null;
  const city = cities?.status === 200 ? cities.data.find(row => String(row.id) === query.city) : null;
  const [districts, compounds] = city
    ? await Promise.all([
        getDistricts(String(city.id), {baseUrl}).catch(() => null),
        getCompounds(String(city.id), {baseUrl}).catch(() => null),
      ])
    : [null, null];
  const children = [...(districts?.status === 200 ? districts.data : []), ...(compounds?.status === 200 ? compounds.data : [])];

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={dict.locationAdmin.title}
        description={authorized ? dict.adminUi.editorDesc : dict.adminUi.authRequiredDesc}
        actions={
          <StatusBadge status={authorized ? 'published' : 'pending'}>
            {authorized ? dict.adminUi.authorizedBadge : dict.adminUi.authRequiredTitle}
          </StatusBadge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <div className="grid gap-5">
          <LocationForm key={String(authorized)} locale={locale} authorized={authorized} />
          {staffVerified && authorized && <Curation locale={locale} status={query} />}
        </div>

        <Card className="grid gap-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[17px] font-semibold text-[var(--foreground)]">{dict.adminUi.treeTitle}</h2>
              <p className="text-[12.5px] text-[var(--muted-foreground)]">{dict.adminUi.levelsHint}</p>
            </div>
            <StatusBadge status="brand">{governorates.length}</StatusBadge>
          </div>
          {governorates.length > 0 ? (
            <div className="max-h-[540px] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border)]">
              <table className="w-full border-collapse text-start text-[13px]">
                <thead className="sticky top-0 bg-[var(--background)]">
                  <tr className="border-b border-[var(--border)] text-[11px] font-semibold text-[var(--muted-foreground)]">
                    <th className="px-3.5 py-2.5 text-start">{dict.adminUi.colId}</th>
                    <th className="px-3.5 py-2.5 text-start">{dict.adminUi.colNameAr}</th>
                    <th className="px-3.5 py-2.5 text-start">{dict.adminUi.colSlug}</th>
                  </tr>
                </thead>
                <tbody>
                  {governorates.map(gov => (
                    <tr key={gov.id} className="border-b border-[var(--border)]/60 transition-colors last:border-b-0 hover:bg-[var(--background)]/75">
                      <td className="px-3.5 py-2.5 font-mono text-[12px] text-[var(--muted-foreground)]">{gov.id}</td>
                      <td className="px-3.5 py-2.5 font-medium text-[var(--foreground)]">
                        <Link
                          className="font-semibold text-[var(--foreground)] no-underline transition-colors hover:text-[var(--primary)]"
                          href={`/${locale}/locations?gov=${encodeURIComponent(gov.slug)}`}
                        >
                          {locale === 'ar' ? gov.nameAr : gov.nameEn}
                        </Link>
                      </td>
                      <td className="px-3.5 py-2.5 text-start font-mono text-[11px] text-[var(--primary)]">
                        <span dir="ltr" className="inline-block">{gov.slug}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <AdminEmptyState icon="map-pin" message={dict.home.emptyData} />
          )}
          {cities?.status === 200 && (
            <div className="grid gap-2 border-t border-[var(--border)] pt-3">
              <ul className="grid gap-1.5">
                {cities.data.map(row => (
                  <li key={row.id}>
                    <Link
                      className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)]/70 px-3 py-2 text-[13px] font-medium text-[var(--foreground)] no-underline transition-colors hover:border-[var(--primary)]/40 hover:text-[var(--primary)]"
                      href={`/${locale}/locations?gov=${query.gov}&city=${row.id}`}
                    >
                      <span>{locale === 'ar' ? row.nameAr : row.nameEn}</span>
                      <span className="font-mono text-[12px] text-[var(--muted-foreground)]">#{row.id}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {children.length > 0 && (
            <ul className="grid gap-1.5 border-t border-[var(--border)] pt-3 text-[13px]">
              {children.map(row => (
                <li
                  key={row.id + ':' + row.slug}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--background)] px-3 py-2"
                >
                  <span className="font-medium text-[var(--foreground)]">
                    {row.id} · {locale === 'ar' ? row.nameAr : row.nameEn}
                  </span>
                  <span dir="ltr" className="font-mono text-[11.5px] text-[var(--primary)]">{row.slug}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
