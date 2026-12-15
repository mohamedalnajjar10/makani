import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listAdminCompoundLeads} from '@makani/api-client';
import {compoundLeadStatus} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  adminFieldClass,
  adminLabelClass,
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
  adminTextareaClass,
} from '../../../../components/admin-ui.jsx';
import {updateConsultation} from '../actions.mjs';
import {staffOptions} from '../session.mjs';

/** @param {string} status */
function leadTone(status) {
  if (status === 'CLOSED_WON') return 'published';
  if (status === 'CLOSED_LOST') return 'rejected';
  if (status === 'QUALIFIED' || status === 'ASSIGNED_TO_PARTNER') return 'brand';
  return 'pending';
}

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string, compoundId?: string, budgetMin?: string, budgetMax?: string, error?: string, done?: string}>}} props */
export default async function ConsultationQueue({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const {cursor, compoundId, budgetMin, budgetMax, error, done} = await searchParams;
  const query = {cursor, compoundId: compoundId || undefined, budgetMin: budgetMin || undefined, budgetMax: budgetMax || undefined};
  const result = await listAdminCompoundLeads(query, await staffOptions()).catch(() => null);
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value && key !== 'cursor') next.set(key, value);
  if (result?.status === 200 && result.data.next) next.set('cursor', result.data.next);

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.leadQueue}
        description={messages[locale].adminUi.sectionDesc.leads}
      />

      <Card className="p-5">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
          <label className={adminLabelClass}>
            {labels.compoundId}
            <input inputMode="numeric" name="compoundId" className={adminFieldClass} defaultValue={compoundId} dir="ltr" />
          </label>
          <label className={adminLabelClass}>
            {labels.minBudget}
            <input inputMode="numeric" name="budgetMin" className={adminFieldClass} defaultValue={budgetMin} dir="ltr" />
          </label>
          <label className={adminLabelClass}>
            {labels.maxBudget}
            <input inputMode="numeric" name="budgetMax" className={adminFieldClass} defaultValue={budgetMax} dir="ltr" />
          </label>
          <button type="submit" className={buttonClasses({variant: 'secondary', className: 'self-end'})}>
            {labels.filter}
          </button>
        </form>
      </Card>

      {done && <AdminNotice tone="success">{labels.saved}</AdminNotice>}
      {(error || result?.status !== 200) && <AdminNotice tone="error">{labels.error}</AdminNotice>}
      {result?.status === 200 && result.data.items.length === 0 && (
        <AdminEmptyState icon="message-square" message={labels.none} />
      )}

      {result?.status === 200 && result.data.items.length > 0 && (
        <div className="grid gap-4">
          {result.data.items.map(row => (
            <Card key={row.id} className="grid gap-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[17px] font-bold text-[var(--foreground)]">
                      {row.fullName} · {row.unitType}
                    </h2>
                    <StatusBadge status={leadTone(row.status)}>{labels[row.status]}</StatusBadge>
                  </div>
                  <p className="text-[13px] text-[var(--muted-foreground)]">
                    {labels.compoundId}: <span className="font-mono font-medium text-[var(--foreground)]">{row.compoundId}</span>
                    {row.budgetEgp && <> · <span className="font-mono font-semibold text-[var(--primary)]">{row.budgetEgp}</span></>}
                  </p>
                </div>
                <a
                  dir="ltr"
                  className={buttonClasses({variant: 'outline', size: 'sm', className: 'font-mono no-underline'})}
                  href={`tel:${row.phone}`}
                >
                  {row.phone}
                </a>
              </div>

              <form action={updateConsultation.bind(null, locale, row.id)} className="grid gap-3.5 sm:grid-cols-2">
                <label className={adminLabelClass}>
                  {labels.stage}
                  <select aria-label={labels.stage} name="status" defaultValue={row.status} className={adminFieldClass}>
                    {compoundLeadStatus.options.map(status => <option key={status} value={status}>{labels[status]}</option>)}
                  </select>
                </label>
                <label className={adminLabelClass}>
                  {labels.assignee}
                  <input name="assignee" className={adminFieldClass} defaultValue={row.assignee ?? ''} maxLength={120} />
                </label>
                <label className={`${adminLabelClass} sm:col-span-2`}>
                  {labels.notes}
                  <textarea name="note" className={adminTextareaClass} defaultValue={row.note ?? ''} maxLength={500} />
                </label>
                <div className="sm:col-span-2">
                  <button className={buttonClasses({variant: 'primary', className: 'w-fit'})} type="submit">
                    {labels.save}
                  </button>
                </div>
              </form>
            </Card>
          ))}
        </div>
      )}

      {result?.status === 200 && result.data.next && (
        <div className="flex justify-end">
          <Link
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
            href={`/${locale}/commerce/compound-leads?${next}`}
          >
            {labels.next}
          </Link>
        </div>
      )}
    </div>
  );
}
