import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {getPropertyPhotoPreview, getPropertyReview, listPropertyPublisherHistory} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import curation from '@makani/i18n/location-curation.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  adminFieldClass,
  adminLabelClass,
  AdminNotice,
  AdminPageHeader,
  adminTextareaClass,
} from '../../../../components/admin-ui.jsx';
import {staffOptions} from '../../commerce/session.mjs';
import {updateReview} from '../actions.mjs';
import {resolveReviewErrorMessage} from '../review-errors.mjs';
import {StaffLocationMap} from '../../../../components/staff-location-map.jsx';
import {ReviewShortcuts} from '../shortcuts.jsx';

/** @param {{params: Promise<{locale: string, id: string}>, searchParams: Promise<{error?: string, leased?: string}>}} props */
export default async function ReviewPage({params, searchParams}) {
  const {locale, id} = await params;
  if ((locale !== 'ar' && locale !== 'en') || !viewingId.safeParse(id).success) notFound();
  const options = await staffOptions();
  const result = await getPropertyReview(id, options).catch(() => null);
  if (result?.status === 401 || result?.status === 403) redirect(`/${locale}/commerce`);
  if (result?.status !== 200 || !result.data.editor) notFound();
  const row = result.data;
  const editor = result.data.editor;
  const labels = copy[locale];
  const {error, leased} = await searchParams;
  const errorMessage = resolveReviewErrorMessage(error, labels.reviewErrors, common[locale].error);
  const action = updateReview.bind(null, locale, id, editor.id, row.version);
  const [urls, publisher] = await Promise.all([
    Promise.all(editor.photos.map(async mediaId => ({mediaId, response: await getPropertyPhotoPreview(mediaId, options).catch(() => null)}))),
    listPropertyPublisherHistory(id, options).catch(() => null),
  ]);
  const location = editor.content?.location;

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={`${row.ref} · ${editor.content?.title ?? ''}`}
        actions={
          <Link
            className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
            href={`/${locale}/moderation`}
          >
            {labels.moderation}
          </Link>
        }
      />

      {errorMessage && <AdminNotice tone="error">{errorMessage}</AdminNotice>}
      {leased && <AdminNotice tone="success">{labels.leasedNotice}</AdminNotice>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="grid content-start gap-4 p-6">
          {editor.content?.priceEgp && (
            <div className="inline-flex w-fit items-center rounded-[var(--radius-md)] bg-[var(--pine-50)] px-3.5 py-1.5 font-mono text-[18px] font-bold text-[var(--primary)]">
              {new Intl.NumberFormat(locale, {style: 'currency', currency: 'EGP'}).format(BigInt(editor.content.priceEgp))}
            </div>
          )}

          <p className="text-[14.5px] leading-relaxed text-[var(--foreground)]">{editor.content?.description}</p>

          {location && (
            <p className="text-[13px] text-[var(--muted-foreground)]">
              <strong className="text-[var(--foreground)]">{labels.location}:</strong>{' '}
              {[location.governorateId, location.cityId, location.districtId, location.compoundId].filter(Boolean).join(' / ')}
            </p>
          )}
          {location?.pin && <StaffLocationMap label={labels.location} lat={location.pin.lat} lng={location.pin.lng} />}

          <div className="grid gap-2 border-t border-[var(--border)] pt-4">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)]">{curation[locale].publisher}</h2>
            {publisher?.status === 200 && publisher.data.length ? (
              <ul className="grid gap-2 text-[13px]">
                {publisher.data.map(item => (
                  <li
                    key={item.ref + ':' + item.occurredAt}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--background)] px-3 py-2"
                  >
                    <span className="font-mono text-[12.5px] font-medium text-[var(--foreground)]">
                      {item.ref} · {new Intl.DateTimeFormat(locale, {dateStyle: 'short', timeZone: 'Africa/Cairo'}).format(new Date(item.occurredAt))}
                    </span>
                    <StatusBadge
                      status={item.decision === 'APPROVE' ? 'published' : item.decision === 'REJECT' ? 'rejected' : 'changes'}
                    >
                      {item.decision === 'APPROVE' ? labels.publish : item.decision === 'REJECT' ? labels.reject : labels.changes}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[var(--muted-foreground)]">{common[locale].none}</p>
            )}
          </div>

          <div className="grid gap-2 border-t border-[var(--border)] pt-4">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)]">{labels.history}</h2>
            <ol className="grid gap-1.5 text-[13px] text-[var(--muted-foreground)]">
              {row.history.map(entry => (
                <li key={entry.version} className="rounded-[var(--radius-md)] bg-[var(--background)] px-3 py-2">
                  {entry.occurredAt} · <strong className="text-[var(--foreground)]">{entry.action}</strong>
                  {entry.reason && ` · ${entry.reason}`}
                </li>
              ))}
            </ol>
          </div>
        </Card>

        <Card className="grid content-start gap-4 p-6">
          <h2 className="text-[16px] font-semibold text-[var(--foreground)]">{labels.photos}</h2>
          <div className="grid gap-4">
            {urls.map(({mediaId, response}) => response?.status === 200 && (
              <div key={mediaId} className="grid gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)]/60 p-3">
                <img src={response.data.url} alt={labels.photo} className="h-44 w-full rounded-[var(--radius-md)] object-cover" />
                <form action={action} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="mediaId" value={mediaId} />
                  <input
                    name="reason"
                    className={`${adminFieldClass} flex-1`}
                    aria-label={labels.reason}
                    required
                    maxLength={240}
                  />
                  <button type="submit" name="action" value="revoke" className={buttonClasses({variant: 'outline', size: 'sm'})}>
                    {labels.revoke}
                  </button>
                </form>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="grid gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <p className="text-[13px] text-[var(--muted-foreground)]">{labels.leaseHint}</p>
          {leased && <StatusBadge status="published">{labels.leasedNotice}</StatusBadge>}
        </div>
        <ReviewShortcuts action={action}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={adminLabelClass}>
              {labels.reason}
              <textarea name="reason" className={adminTextareaClass} maxLength={240} />
            </label>
            <label className={adminLabelClass}>
              {curation[locale].decisionPreset}
              <select name="preset" className={adminFieldClass}>
                <option value="" />
                {/** @type {const} */ (['presetDuplicate', 'presetMissing', 'presetLocation']).map(preset => (
                  <option key={preset} value={curation[locale][preset]}>
                    {curation[locale][preset]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button type="submit" name="action" value="lock" className={buttonClasses({variant: 'outline'})}>
              {labels.lock}
            </button>
            <button type="submit" name="action" value="APPROVE" className={buttonClasses({variant: 'primary'})}>
              {labels.publish}
            </button>
            <button type="submit" name="action" value="REQUEST_CHANGES" className={buttonClasses({variant: 'secondary'})}>
              {labels.changes}
            </button>
            <button type="submit" name="action" value="REJECT" className={buttonClasses({variant: 'destructive'})}>
              {labels.reject}
            </button>
          </div>
        </ReviewShortcuts>
      </Card>
    </div>
  );
}
