import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listModerationQueue} from '@makani/api-client';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {AdminEmptyState, AdminNotice, AdminPageHeader} from '../../../components/admin-ui.jsx';
import {staffOptions} from '../commerce/session.mjs';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string}>}} props */
export default async function ModerationPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const {cursor} = await searchParams;
  const result = await listModerationQueue({cursor}, await staffOptions()).catch(() => null);
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  const labels = copy[locale];
  const base = `/${locale}/moderation`;
  const format = new Intl.DateTimeFormat(locale, {timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short'});

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.moderation}
        description={messages[locale].adminUi.sectionDesc.moderation}
      />

      {result?.status !== 200 && <AdminNotice tone="error">{common[locale].error}</AdminNotice>}
      {result?.status === 200 && result.data.items.length === 0 && (
        <AdminEmptyState icon="clipboard-check" message={common[locale].none} />
      )}

      {result?.status === 200 && result.data.items.length > 0 && (
        <div className="grid gap-3.5">
          {result.data.items.map(row => (
            <Card
              key={row.id}
              className="grid gap-3 p-5 transition-colors hover:border-[var(--primary)]/40"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid gap-1">
                  <Link
                    className="text-[16px] font-bold text-[var(--foreground)] no-underline transition-colors hover:text-[var(--primary)]"
                    href={`${base}/${row.id}`}
                  >
                    <span dir="ltr" className="me-2 inline-block font-mono text-[13px] text-[var(--primary)]">
                      {row.ref}
                    </span>
                    {row.title}
                  </Link>
                  <p className="text-[13px] text-[var(--muted-foreground)]">
                    {labels.publisher}: <span className="font-medium text-[var(--foreground)]">{row.publisher}</span> ·{' '}
                    {format.format(new Date(row.submittedAt))}
                  </p>
                </div>

                <Link
                  href={`${base}/${row.id}`}
                  className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
                >
                  {labels.review}
                </Link>
              </div>

              {(row.isNew || row.duplicate || row.reports > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {row.isNew && <StatusBadge status="pending">{labels.newPublisher}</StatusBadge>}
                  {row.duplicate && <StatusBadge status="changes">{labels.duplicate}</StatusBadge>}
                  {row.reports > 0 && (
                    <StatusBadge status="rejected">
                      {labels.report} {row.reports}
                    </StatusBadge>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {result?.status === 200 && result.data.next && (
        <div className="flex justify-end">
          <Link
            href={`${base}?cursor=${encodeURIComponent(result.data.next)}`}
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
          >
            {common[locale].next}
          </Link>
        </div>
      )}
    </div>
  );
}
