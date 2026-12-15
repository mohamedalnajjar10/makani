import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {getAdminOverviewMetrics, getStaffQueues, listAuditEvents} from '@makani/api-client';
import {auditFilters} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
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
} from '../../../../components/admin-ui.jsx';
import {staffOptions} from '../../commerce/session.mjs';
import {reindex} from '../actions.mjs';

const indicators = /** @type {const} */ (['newListings', 'approved', 'rejected', 'newUsers', 'medianReviewSeconds', 'leads', 'recordedRevenueEgp']);

/** @param {{params: Promise<{locale: string, screen: string}>, searchParams: Promise<Record<string, string | undefined>>}} props */
export default async function OperationsPage({params, searchParams}) {
  const {locale, screen} = await params;
  if ((locale !== 'ar' && locale !== 'en') || (screen !== 'metrics' && screen !== 'audit' && screen !== 'tools')) notFound();
  const query = await searchParams;
  const labels = copy[locale];
  const shared = common[locale];
  const desc = messages[locale].adminUi.sectionDesc[screen];
  const normalized = auditFilters.safeParse(Object.fromEntries(Object.entries(query).filter(([, v]) => v)));
  const options = await staffOptions();
  const metrics = screen !== 'audit' ? await getAdminOverviewMetrics(options).catch(() => null) : null;
  const events = screen === 'audit' && normalized.success ? await listAuditEvents(normalized.data, options).catch(() => null) : null;
  if (metrics?.status === 401 || metrics?.status === 403 || events?.status === 401 || events?.status === 403) redirect(`/${locale}/commerce`);
  const queues = screen === 'tools' && metrics?.status === 200 ? await getStaffQueues(options).catch(() => null) : null;
  const hasError = Boolean(query.error) || (screen === 'audit' ? events?.status !== 200 : metrics?.status !== 200);
  const next = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => key !== 'cursor' && value ? [[key, value]] : []));
  if (events?.status === 200 && events.data.next) next.set('cursor', events.data.next);

  return (
    <div className="grid gap-6">
      <AdminPageHeader title={labels[screen]} description={desc} />

      {hasError && <AdminNotice tone="error">{shared.error}</AdminNotice>}
      {query.done && <AdminNotice tone="success">{shared.saved}</AdminNotice>}

      {screen === 'metrics' && metrics?.status === 200 && (
        <div className="grid gap-6">
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {indicators.map(key => (
              <Card key={key} className="grid gap-2 p-5">
                <h2 className="text-[13px] font-medium text-[var(--muted-foreground)]">{labels[key]}</h2>
                <p className="font-mono text-[26px] font-bold text-[var(--foreground)]">
                  {metrics.data[key] ?? labels.unavailable}
                </p>
              </Card>
            ))}
          </section>

          <Card className="grid gap-4 p-6">
            <h2 className="text-[17px] font-bold text-[var(--foreground)]">{labels.distribution}</h2>
            {metrics.data.distributions.length > 0 ? (
              <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border)]">
                <table className="w-full border-collapse text-start text-[14px]">
                  <tbody>
                    {metrics.data.distributions.map(row => (
                      <tr
                        key={row.governorate + '-' + row.category}
                        className="border-b border-[var(--border)]/70 transition-colors last:border-b-0 hover:bg-[var(--background)]/75"
                      >
                        <td className="px-4 py-3 font-medium text-[var(--foreground)]">
                          {row.governorate} / {row.category}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-semibold text-[var(--primary)]">
                          {row.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <AdminEmptyState icon="bar-chart" message={shared.none} />
            )}
          </Card>
        </div>
      )}

      {screen === 'audit' && (
        <div className="grid gap-5">
          <Card className="p-5">
            <form method="get" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {/** @type {const} */ ([['actorId', 'actor'], ['resourceId', 'entity'], ['from', 'from'], ['to', 'to']]).map(([name, label]) => (
                <label key={name} className={adminLabelClass}>
                  {labels[label]}
                  <input
                    type={name.endsWith('Id') ? 'text' : 'date'}
                    name={name}
                    defaultValue={query[name]}
                    className={adminFieldClass}
                    dir="ltr"
                  />
                </label>
              ))}
              <div className="sm:col-span-2 lg:col-span-4">
                <button type="submit" className={buttonClasses({variant: 'primary', className: 'w-fit'})}>
                  {shared.filter}
                </button>
              </div>
            </form>
          </Card>

          {events?.status === 200 && events.data.items.length === 0 && (
            <AdminEmptyState icon="file-text" message={shared.none} />
          )}

          {events?.status === 200 && events.data.items.length > 0 && (
            <div className="grid gap-3">
              {events.data.items.map(event => (
                <Card key={event.id} className="grid gap-2.5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status="brand">{event.event}</StatusBadge>
                    <span dir="ltr" className="font-mono text-[12px] text-[var(--muted-foreground)]">{event.createdAt}</span>
                  </div>
                  <div className="grid gap-1 text-[13px] text-[var(--muted-foreground)] sm:grid-cols-2">
                    <p>{labels.actor}: <span dir="ltr" className="font-mono text-[var(--foreground)]">{event.actorId ?? '—'}</span></p>
                    <p>{labels.entity}: <span dir="ltr" className="font-mono text-[var(--foreground)]">{event.resourceId ?? '—'}</span></p>
                  </div>
                  {event.changes && (
                    <details className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)]/70 p-3">
                      <summary className="cursor-pointer text-[13px] font-semibold text-[var(--primary)]">
                        {labels.diff}
                      </summary>
                      <pre dir="ltr" className="mt-2 overflow-auto font-mono text-[12px] text-[var(--foreground)]">
                        {JSON.stringify(event.changes, null, 2)}
                      </pre>
                    </details>
                  )}
                </Card>
              ))}
            </div>
          )}

          {events?.status === 200 && events.data.next && (
            <div className="flex justify-end">
              <Link
                className={buttonClasses({variant: 'outline', className: 'no-underline'})}
                href={`/${locale}/operations/audit?${next}`}
              >
                {shared.next}
              </Link>
            </div>
          )}
        </div>
      )}

      {screen === 'tools' && metrics?.status === 200 && (
        <div className="grid gap-5">
          <Card className="grid gap-4 p-6">
            <form action={reindex.bind(null, locale)} className="flex flex-wrap gap-3">
              <button type="submit" name="action" value="reindex" className={buttonClasses({variant: 'primary'})}>
                {labels.reindex}
              </button>
              <button type="submit" name="action" value="cache" className={buttonClasses({variant: 'outline'})}>
                {labels.clearCache}
              </button>
            </form>
          </Card>

          <Card className="grid gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
              <h2 className="text-[17px] font-bold text-[var(--foreground)]">{labels.queues}</h2>
              <a
                href="/v1/admin/tools/bull-board"
                className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
              >
                {labels.bullBoard}
              </a>
            </div>
            {queues?.status === 200 ? (
              queues.data.pending.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {queues.data.pending.map(row => (
                    <div
                      key={row.event}
                      className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-[13.5px]"
                    >
                      <span dir="ltr" className="font-mono text-[var(--foreground)]">{row.event}</span>
                      <StatusBadge status="pending">{row.count}</StatusBadge>
                    </div>
                  ))}
                </div>
              ) : (
                <AdminEmptyState icon="wrench" message={shared.none} />
              )
            ) : (
              <p className="text-[14px] text-[var(--muted-foreground)]">{labels.unavailable}</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
