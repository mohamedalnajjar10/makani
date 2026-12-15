import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {getMe, listReportedProperties} from '@makani/api-client';
import copy from '@makani/i18n/reporting.json';
import commerce from '@makani/i18n/commerce.json';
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
} from '../../../components/admin-ui.jsx';
import {staffOptions} from '../commerce/session.mjs';
import {handleReport} from '../commerce/actions.mjs';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string, error?: string, done?: string}>}} props */
export default async function AdminReportsPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const {cursor, error, done} = await searchParams;
  const options = await staffOptions();
  const [profile, page] = await Promise.all([
    getMe(options).catch(() => null),
    listReportedProperties({cursor}, options).catch(() => null),
  ]);
  if (profile?.status === 401 || page?.status === 401 || page?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];
  const common = commerce[locale];

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.queue}
        description={messages[locale].adminUi.sectionDesc.reports}
      />

      {error && <AdminNotice tone="error">{common.error}</AdminNotice>}
      {done && <AdminNotice tone="success">{common.saved}</AdminNotice>}
      {page?.status !== 200 && <AdminNotice tone="error">{common.error}</AdminNotice>}
      {page?.status === 200 && page.data.items.length === 0 && (
        <AdminEmptyState icon="flag" message={common.none} />
      )}

      {page?.status === 200 && page.data.items.length > 0 && (
        <div className="grid gap-4">
          {page.data.items.map(group => (
            <Card key={group.propertyId} className="grid gap-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <h2 className="font-mono text-[16px] font-bold text-[var(--foreground)]">{group.ref}</h2>
                <StatusBadge status="rejected">{group.count}</StatusBadge>
              </div>

              <div className="grid gap-3">
                {group.reports.map(report => (
                  <form
                    key={report.id}
                    action={handleReport.bind(null, locale, report.id)}
                    className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)]/70 p-4"
                  >
                    <p className="text-[14px] font-medium text-[var(--foreground)]">
                      {labels.reportReasons[report.reason]}
                      {report.details && (
                        <span className="font-normal text-[var(--muted-foreground)]"> · {report.details}</span>
                      )}
                    </p>
                    <label className={adminLabelClass}>
                      {labels.audit}
                      <input name="note" required maxLength={240} className={adminFieldClass} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button name="action" value="HIDE" className={buttonClasses({variant: 'secondary', size: 'sm'})} type="submit">
                        {labels.hide}
                      </button>
                      <button name="action" value="WARN" className={buttonClasses({variant: 'outline', size: 'sm'})} type="submit">
                        {labels.warn}
                      </button>
                      <button name="action" value="DISMISS" className={buttonClasses({variant: 'ghost', size: 'sm'})} type="submit">
                        {labels.dismiss}
                      </button>
                      {profile?.status === 200 && profile.data.role === 'ADMIN' && (
                        <button name="action" value="BAN" className={buttonClasses({variant: 'destructive', size: 'sm'})} type="submit">
                          {labels.ban}
                        </button>
                      )}
                    </div>
                  </form>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {page?.status === 200 && page.data.next && (
        <div className="flex justify-end">
          <Link
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
            href={`/${locale}/reports?cursor=${page.data.next}`}
          >
            {common.next}
          </Link>
        </div>
      )}
    </div>
  );
}
