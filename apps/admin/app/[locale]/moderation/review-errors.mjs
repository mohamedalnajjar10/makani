export const ALLOWED_REVIEW_ERROR_CODES = new Set([
  'REVIEW_LOCK_REQUIRED',
  'REVIEW_LOCKED',
  'STALE_PROPERTY_VERSION',
  'REVISION_NOT_SUBMITTED',
  'OWNER_NOT_ELIGIBLE',
  'LISTING_QUOTA_REACHED',
  'PHOTOS_NOT_READY',
  'REASON_REQUIRED',
  'GENERIC_ERROR',
]);

/**
 * @typedef {'REVIEW_LOCK_REQUIRED' | 'REVIEW_LOCKED' | 'STALE_PROPERTY_VERSION' | 'REVISION_NOT_SUBMITTED' | 'OWNER_NOT_ELIGIBLE' | 'LISTING_QUOTA_REACHED' | 'PHOTOS_NOT_READY' | 'REASON_REQUIRED' | 'GENERIC_ERROR'} ReviewErrorCode
 */

/**
 * Extracts an allowlisted review error code from an API client response.
 * Any unrecognized or missing code falls back safely to `GENERIC_ERROR`.
 *
 * @param {{status?: number, data?: unknown} | null | undefined} result
 * @returns {ReviewErrorCode}
 */
export function extractReviewErrorCode(result) {
  const data = result && typeof result === 'object' ? result.data : null;
  const raw = data && typeof data === 'object' && 'code' in data ? /** @type {{code?: unknown}} */ (data).code : null;
  if (typeof raw === 'string' && ALLOWED_REVIEW_ERROR_CODES.has(raw)) {
    return /** @type {ReviewErrorCode} */ (raw);
  }
  return 'GENERIC_ERROR';
}

/**
 * Resolves a query-string error code to its localized message using the allowlist.
 *
 * @param {string | undefined} rawCode
 * @param {Record<string, string> | undefined} errorMap
 * @param {string} fallback
 * @returns {string}
 */
export function resolveReviewErrorMessage(rawCode, errorMap, fallback) {
  if (!rawCode) return '';
  if (ALLOWED_REVIEW_ERROR_CODES.has(rawCode) && errorMap && rawCode in errorMap) {
    return errorMap[rawCode];
  }
  return (errorMap && errorMap.GENERIC_ERROR) || fallback;
}

/**
 * Executes a moderation review decision with safe automatic lock acquisition:
 * - If the decision fails with `409 REVIEW_LOCK_REQUIRED`, attempts to acquire a 10-minute
 *   lock via `lock()`.
 * - If locking fails (for example `409 REVIEW_LOCKED` because another moderator holds the lock),
 *   stops immediately and returns that exact allowlisted error code without bypassing protection.
 * - If locking succeeds (`201`), immediately retries `decide()`.
 *
 * @template {{status: number, data?: unknown} | null} TDecide
 * @template {{status: number, data?: unknown} | null} TLock
 * @param {{decide: () => Promise<TDecide>, lock: () => Promise<TLock>}} handlers
 * @returns {Promise<{ok: true, result: TDecide} | {ok: false, errorCode: ReviewErrorCode}>}
 */
export async function executeReviewDecisionWithAutoLock({decide, lock}) {
  const first = await decide();
  if (first?.status === 201) return {ok: true, result: first};

  const firstCode = extractReviewErrorCode(first);
  if (first?.status === 409 && firstCode === 'REVIEW_LOCK_REQUIRED') {
    const leased = await lock();
    if (leased?.status !== 201) {
      return {ok: false, errorCode: extractReviewErrorCode(leased)};
    }
    const second = await decide();
    if (second?.status === 201) return {ok: true, result: second};
    return {ok: false, errorCode: extractReviewErrorCode(second)};
  }

  return {ok: false, errorCode: firstCode};
}
