import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listAdminPlanRequests} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {
  adminFieldClass,
  adminLabelClass,
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
} from '../../../../components/admin-ui.jsx';
import {activateRequest, declineRequest} from '../actions.mjs';
import {staffOptions} from '../session.mjs';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string, error?: string, done?: string, declined?: string}>}} props */
export default async function PlansQueue({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const query = await searchParams;
  const cursor = viewingId.optional().safeParse(query.cursor);
  if (!cursor.success) redirect(`/${locale}/commerce/plans`);
  const result = await listAdminPlanRequests({cursor: cursor.data}, await staffOptions()).catch(() => null);
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.planQueue}
        description={messages[locale].adminUi.sectionDesc.plans}
      />

      {query.declined && <AdminNotice tone="success">{labels.DECLINED}</AdminNotice>}
      {query.done && <AdminNotice tone="success">{labels.ACTIVATED}</AdminNotice>}
      {(query.error || result?.status !== 200) && <AdminNotice tone="error">{labels.error}</AdminNotice>}

      {result?.status === 200 && result.data.items.length === 0 && (
        <AdminEmptyState icon="inbox" message={labels.none} />
      )}

      {result?.status === 200 && result.data.items.length > 0 && (
        <div className="grid gap-4">
          {result.data.items.map(row => (
            <Card key={row.id} className="grid gap-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div className="grid gap-1">
                  <h2 className="text-[17px] font-bold text-[var(--foreground)]">
                    {locale === 'ar' ? row.nameAr : row.nameEn}
                  </h2>
                  {row.agency && <p className="text-[14px] font-medium text-[var(--primary)]">{row.agency}</p>}
                  {row.note && <p className="text-[13.5px] text-[var(--muted-foreground)]">{row.note}</p>}
                </div>
                <a
                  dir="ltr"
                  className={buttonClasses({variant: 'outline', size: 'sm', className: 'font-mono no-underline'})}
                  href={`tel:${row.phone}`}
                >
                  {row.phone}
                </a>
              </div>

              <form
                action={activateRequest.bind(null, locale, row.userId, row.id, randomUUID())}
                className="flex flex-wrap items-end gap-3"
              >
                <label className={`${adminLabelClass} min-w-[200px] flex-1`}>
                  {labels.revenueRef}
                  <input name="externalRef" maxLength={120} className={adminFieldClass} />
                </label>
                <label className={`${adminLabelClass} min-w-[180px]`}>
                  {labels.externalRevenue}
                  <input name="revenue" inputMode="numeric" className={adminFieldClass} dir="ltr" />
                </label>
                <button className={buttonClasses({variant: 'primary'})} type="submit">{labels.activate}</button>
              </form>

              <form
                action={declineRequest.bind(null, locale, row.id)}
                className="flex flex-wrap items-end gap-3 border-t border-[var(--border)] pt-3"
              >
                <label className={`${adminLabelClass} min-w-[220px] flex-1`}>
                  {labels.reason}
                  <input name="reason" maxLength={240} required className={adminFieldClass} />
                </label>
                <button className={buttonClasses({variant: 'outline'})} type="submit">{labels.declinePlan}</button>
              </form>
            </Card>
          ))}
        </div>
      )}

      {result?.status === 200 && result.data.next && (
        <div className="flex justify-end">
          <Link
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
            href={`/${locale}/commerce/plans?cursor=${result.data.next}`}
          >
            {labels.next}
          </Link>
        </div>
      )}
    </div>
  );
}
