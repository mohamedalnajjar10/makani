import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listAdminSponsors} from '@makani/api-client';
import {sponsorType} from '@makani/validation';
import copy from '@makani/i18n/sponsors.json';
import common from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {cairoDateTimeInput} from '@makani/ui/lib/cairo-time';
import {
  adminCheckboxClass,
  adminFieldClass,
  adminLabelClass,
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
} from '../../../components/admin-ui.jsx';
import {editSponsor} from '../commerce/actions.mjs';
import {staffOptions} from '../commerce/session.mjs';

/** @typedef {import('@makani/api-client').ListAdminSponsors200ItemsItem} ExistingSlot */

/** @param {{locale: 'ar' | 'en', id: string, slot?: ExistingSlot}} props */
function SponsorEditor({locale, id, slot}) {
  const labels = copy[locale];
  return (
    <Card className="grid gap-4 p-6">
      {slot && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <h2 className="text-[16px] font-bold text-[var(--foreground)]">
            {locale === 'ar' ? slot.nameAr : slot.nameEn}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={slot.active ? 'published' : 'archived'}>
              {labels[slot.type]}
            </StatusBadge>
            <span className="font-mono text-[12px] text-[var(--muted-foreground)]">
              {labels.impressions}: {slot.impressions} / {labels.clicks}: {slot.clicks}
            </span>
          </div>
        </div>
      )}

      <form action={editSponsor.bind(null, locale, id)} className="grid gap-4">
        <label className={adminLabelClass}>
          {labels.title}
          <select aria-label={labels.title} name="type" className={adminFieldClass} defaultValue={slot?.type ?? 'HOME_BANNER'}>
            {sponsorType.options.map(type => <option key={type} value={type}>{labels[type]}</option>)}
          </select>
        </label>

        <div className="grid gap-3.5 md:grid-cols-2">
          {/** @type {const} */ (['nameAr', 'nameEn', 'image', 'target']).map(name => (
            <label key={name} className={adminLabelClass}>
              {labels[name]}
              <input
                name={name}
                required
                className={adminFieldClass}
                dir={name === 'nameAr' ? 'rtl' : 'ltr'}
                defaultValue={name === 'image' ? slot?.imageUrl : name === 'target' ? slot?.targetUrl : slot?.[name]}
              />
            </label>
          ))}
          {/** @type {const} */ (['gov', 'city', 'district', 'category']).map(name => (
            <label key={name} className={adminLabelClass}>
              {labels[name]}
              <input name={name} type="number" min={1} className={adminFieldClass} defaultValue={slot?.[name] ?? ''} dir="ltr" />
            </label>
          ))}
          {/** @type {const} */ (['startsAt', 'endsAt']).map(name => (
            <label key={name} className={adminLabelClass}>
              {labels[name]}
              <input
                name={name}
                type="datetime-local"
                required
                className={adminFieldClass}
                dir="ltr"
                defaultValue={slot ? cairoDateTimeInput(slot[name]) : undefined}
              />
            </label>
          ))}
          <label className={adminLabelClass}>
            {labels.priority}
            <input name="priority" type="number" min={0} max={100} className={adminFieldClass} defaultValue={slot?.priority ?? 0} required dir="ltr" />
          </label>
          <div className="flex items-end">
            <label className={adminCheckboxClass}>
              <input name="active" type="checkbox" defaultChecked={slot?.active ?? true} />
              <span>{labels.active}</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button type="submit" className={buttonClasses({variant: 'primary'})}>{labels.save}</button>
          {slot?.active && (
            <button type="submit" name="action" value="disable" formNoValidate className={buttonClasses({variant: 'outline'})}>
              {labels.disable}
            </button>
          )}
        </div>
      </form>
    </Card>
  );
}

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{error?: string, done?: string, cursor?: string}>}} props */
export default async function SponsorAdminPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const {cursor, error, done} = await searchParams;
  const result = await listAdminSponsors({cursor}, await staffOptions()).catch(() => null);
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.title}
        description={messages[locale].adminUi.sectionDesc.sponsored}
      />

      {done && <AdminNotice tone="success">{common[locale].saved}</AdminNotice>}
      {(error || result?.status !== 200) && <AdminNotice tone="error">{common[locale].error}</AdminNotice>}

      <details className="group grid gap-3">
        <summary className={buttonClasses({variant: 'primary', className: 'w-fit list-none'})}>
          {labels.newSlot}
        </summary>
        <div className="mt-3">
          <SponsorEditor locale={locale} id={randomUUID()} />
        </div>
      </details>

      {result?.status === 200 && result.data.items.length === 0 && (
        <AdminEmptyState icon="megaphone" message={common[locale].none} />
      )}

      {result?.status === 200 && result.data.items.length > 0 && (
        <div className="grid gap-4">
          {result.data.items.map(slot => <SponsorEditor key={slot.id} id={slot.id} slot={slot} locale={locale} />)}
        </div>
      )}

      {result?.status === 200 && result.data.next && (
        <div className="flex justify-end">
          <Link
            href={`/${locale}/sponsored-slots?cursor=${result.data.next}`}
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
          >
            {common[locale].next}
          </Link>
        </div>
      )}
    </div>
  );
}
