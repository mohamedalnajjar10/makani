'use server';

import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {decidePropertyReview, lockPropertyReview, revokePropertyPhoto} from '@makani/api-client';
import {photoRevocation, reviewDecision, viewingId} from '@makani/validation';
import {staffOrigin, withStaffRetry} from '../commerce/session.mjs';
import {executeReviewDecisionWithAutoLock, extractReviewErrorCode} from './review-errors.mjs';

/** @param {'ar' | 'en'} locale @param {string} id @param {string} revisionId @param {number} version @param {FormData} form */
export async function updateReview(locale, id, revisionId, version, form) {
  if (locale !== 'ar' && locale !== 'en') redirect('/ar/commerce');
  const path = `/${locale}/moderation/${id}`;
  if (!viewingId.safeParse(id).success || !viewingId.safeParse(revisionId).success || !(await staffOrigin())) {
    redirect(`/${locale}/moderation`);
  }

  const action = form.get('action');

  if (action === 'lock') {
    const result = await withStaffRetry(options => lockPropertyReview(id, revisionId, {version}, options).catch(() => null));
    if (result?.status === 201) redirect(`${path}?leased=1`);
    redirect(`${path}?error=${encodeURIComponent(extractReviewErrorCode(result))}`);
  }

  if (action === 'revoke') {
    const reason = String(form.get('reason') ?? '').trim();
    if (!reason) redirect(`${path}?error=REASON_REQUIRED`);
    const input = photoRevocation.safeParse({version, mediaId: form.get('mediaId'), reason});
    if (!input.success) redirect(`${path}?error=GENERIC_ERROR`);
    const result = await withStaffRetry(options => revokePropertyPhoto(id, input.data, options).catch(() => null));
    if (result?.status === 201) {
      revalidatePath(path);
      redirect(path);
    }
    redirect(`${path}?error=${encodeURIComponent(extractReviewErrorCode(result))}`);
  }

  const reason = String(form.get('reason') ?? '').trim() || String(form.get('preset') ?? '').trim() || undefined;
  if ((action === 'REJECT' || action === 'REQUEST_CHANGES') && !reason) {
    redirect(`${path}?error=REASON_REQUIRED`);
  }

  const input = reviewDecision.safeParse({version, revisionId, decision: action, reason});
  if (!input.success) redirect(`${path}?error=GENERIC_ERROR`);

  const outcome = await executeReviewDecisionWithAutoLock({
    decide: () => withStaffRetry(options => decidePropertyReview(id, input.data, options).catch(() => null)),
    lock: () => withStaffRetry(options => lockPropertyReview(id, revisionId, {version}, options).catch(() => null)),
  });

  if (outcome.ok) {
    revalidatePath(`/${locale}/moderation`);
    redirect(`/${locale}/moderation`);
  }

  redirect(`${path}?error=${encodeURIComponent(outcome.errorCode)}`);
}
