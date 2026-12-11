import {cookies} from 'next/headers';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getAdminFactorStatus,getCities,getCompounds,getDistricts,getGovernorates,getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {AdminShell} from '@makani/ui/components/admin-shell';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {LocationForm} from './form.jsx';
import {Curation} from './curation.jsx';
import {staffOptions} from '../commerce/session.mjs';

/** @param {{params: Promise<{locale: string}>,searchParams:Promise<{gov?:string,city?:string,error?:string,done?:string,conflict?:string}>}} props */
export default async function Locations({params,searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const dict = messages[locale];
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const token = (await cookies()).get('makani_admin_access')?.value;
  const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';

  const staff=await staffOptions();
  const factor=staff.headers.has('authorization') ? await getAdminFactorStatus(staff).catch(()=>null) : null;
  const staffVerified=factor?.status===200 && (!factor.data.required || Boolean(factor.data.verifiedUntil));
  const profileOptions=staffVerified ? staff : token ? {baseUrl,cache:/** @type {const} */('no-store'),headers:{authorization:`Bearer ${token}`}} : null;
  const [profile, governoratesRes] = await Promise.all([
    profileOptions ? getMe(profileOptions).catch(() => null) : null,
    getGovernorates({baseUrl, cache: 'no-store'}).catch(() => null),
  ]);

  const authorized = profile?.status === 200 && profile.data.role === 'ADMIN';
  const governorates = governoratesRes?.status === 200 && Array.isArray(governoratesRes.data)
    ? governoratesRes.data
    : [];

  const query=await searchParams;
  const governorate=governorates.find(row=>row.slug===query.gov);
  const cities=governorate ? await getCities(governorate.slug,{baseUrl}).catch(()=>null) : null;
  const city=cities?.status===200 ? cities.data.find(row=>String(row.id)===query.city) : null;
  const [districts,compounds]=city ? await Promise.all([
    getDistricts(String(city.id),{baseUrl}).catch(()=>null),getCompounds(String(city.id),{baseUrl}).catch(()=>null),
  ]) : [null,null];
  const children=[...(districts?.status===200?districts.data:[]),...(compounds?.status===200?compounds.data:[])];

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
          <div className="grid gap-4">
            <LocationForm key={String(authorized)} locale={locale} authorized={authorized} staffVerified={staffVerified} />
            {staffVerified&&authorized&&<Curation locale={locale} status={query} />}
          </div>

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
                          <Link className="underline" href={`/${locale}/locations?gov=${encodeURIComponent(gov.slug)}`}>
                            {locale === 'ar' ? gov.nameAr : gov.nameEn}
                          </Link>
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
            {cities?.status===200&&<ul className="grid gap-2">
              {cities.data.map(row=><li key={row.id}><Link className="underline" href={`/${locale}/locations?gov=${query.gov}&city=${row.id}`}>
                {row.id} · {locale==='ar'?row.nameAr:row.nameEn}
              </Link></li>)}
            </ul>}
            {children.length>0&&<ul className="grid gap-2">{children.map(row=><li key={row.id+':'+row.slug}>
              {row.id} · {locale==='ar'?row.nameAr:row.nameEn} · {row.slug}
            </li>)}</ul>}
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
