import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listStaffTaxonomy, listStaffSynonyms} from '@makani/api-client';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  adminCheckboxClass,
  adminFieldClass,
  adminLabelClass,
  AdminNotice,
  AdminPageHeader,
  adminTextareaClass,
} from '../../../../components/admin-ui.jsx';
import {staffOptions} from '../../commerce/session.mjs';
import {applySynonyms, editSynonym, editTaxonomy} from '../actions.mjs';

/** @param {{params: Promise<{locale: string, screen: string}>, searchParams: Promise<{cursor?: string, error?: string, done?: string}>}} props */
export default async function StaffSettings({params, searchParams}) {
  const {locale, screen} = await params;
  if ((locale !== 'ar' && locale !== 'en') || (screen !== 'taxonomy' && screen !== 'synonyms')) notFound();
  const {cursor, error, done} = await searchParams;
  const options = await staffOptions();
  const items = screen === 'taxonomy' ? await listStaffTaxonomy(options).catch(() => null) : null;
  const synonyms = screen === 'synonyms' ? await listStaffSynonyms({cursor}, options).catch(() => null) : null;
  const result = items ?? synonyms;
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];
  const shared = common[locale];
  const desc = messages[locale].adminUi.sectionDesc[screen];

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels[screen]}
        description={desc}
        actions={
          synonyms?.status === 200 ? (
            <form action={applySynonyms.bind(null, locale)}>
              <button type="submit" className={buttonClasses({variant: 'primary'})}>
                {labels.applySynonyms}
              </button>
            </form>
          ) : undefined
        }
      />

      {(error || result?.status !== 200) && <AdminNotice tone="error">{shared.error}</AdminNotice>}
      {done && <AdminNotice tone="success">{shared.saved}</AdminNotice>}

      {items?.status === 200 && (
        <div className="grid gap-3.5">
          {items.data.map(item => (
            <Card key={item.kind + '-' + item.id} className="grid gap-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[16px] font-bold text-[var(--foreground)]">
                  {locale === 'ar' ? item.nameAr : item.nameEn}
                </p>
                <div className="flex items-center gap-2">
                  <StatusBadge status="brand">{labels[item.kind]}</StatusBadge>
                  <StatusBadge status={item.active ? 'published' : 'archived'}>
                    {item.active ? messages[locale].locationAdmin.active : messages[locale].locationAdmin.inactive}
                  </StatusBadge>
                </div>
              </div>

              <form className="flex flex-wrap items-end gap-3" action={editTaxonomy.bind(null, locale, item.kind, item.id)}>
                <label className={`${adminLabelClass} w-28`}>
                  {labels.order}
                  <input name="order" type="number" min={0} max={1000} required defaultValue={item.order} className={adminFieldClass} dir="ltr" />
                </label>
                <label className={adminCheckboxClass}>
                  <input name="active" type="checkbox" defaultChecked={item.active} />
                  <span>{shared.active}</span>
                </label>
                {item.purposes && (
                  <fieldset className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)]/70 px-3 py-1.5 text-[13px]">
                    <legend className="px-1 text-[11px] font-semibold text-[var(--muted-foreground)]">{shared.purpose}</legend>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input type="checkbox" name="purpose" value="SALE" defaultChecked={item.purposes.includes('SALE')} />
                      <span>{shared.sale}</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input type="checkbox" name="purpose" value="RENT" defaultChecked={item.purposes.includes('RENT')} />
                      <span>{shared.rent}</span>
                    </label>
                  </fieldset>
                )}
                <button type="submit" className={buttonClasses({variant: 'secondary'})}>{shared.save}</button>
              </form>
            </Card>
          ))}
        </div>
      )}

      {synonyms?.status === 200 && (
        <div className="grid gap-4">
          <Card className="p-6">
            <form action={editSynonym.bind(null, locale)} className="grid gap-3.5">
              <label className={adminLabelClass}>
                {labels.term}
                <input name="term" className={adminFieldClass} required maxLength={80} />
              </label>
              <label className={adminLabelClass}>
                {labels.words}
                <textarea name="values" className={adminTextareaClass} required maxLength={1215} />
              </label>
              <button type="submit" className={buttonClasses({variant: 'primary', className: 'w-fit'})}>
                {shared.save}
              </button>
            </form>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {synonyms.data.items.map(item => (
              <Card key={item.term} className="p-5">
                <form action={editSynonym.bind(null, locale)} className="grid gap-3">
                  <h2 className="text-[16px] font-bold text-[var(--foreground)]">{item.term}</h2>
                  <input name="term" type="hidden" value={item.term} />
                  <label className={adminLabelClass}>
                    {labels.words}
                    <textarea name="values" className={adminTextareaClass} required maxLength={1215} defaultValue={item.values.join('\n')} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={buttonClasses({variant: 'secondary', size: 'sm'})}>{shared.save}</button>
                    <button type="submit" name="action" value="delete" formNoValidate className={buttonClasses({variant: 'destructive', size: 'sm'})}>
                      {labels.delete}
                    </button>
                  </div>
                </form>
              </Card>
            ))}
          </div>

          {synonyms.data.next && (
            <div className="flex justify-end">
              <Link
                className={buttonClasses({variant: 'outline', className: 'no-underline'})}
                href={`/${locale}/settings/synonyms?cursor=${encodeURIComponent(synonyms.data.next)}`}
              >
                {shared.next}
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
