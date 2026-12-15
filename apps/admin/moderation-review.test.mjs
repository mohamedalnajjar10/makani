import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
  ALLOWED_REVIEW_ERROR_CODES,
  executeReviewDecisionWithAutoLock,
  extractReviewErrorCode,
  resolveReviewErrorMessage,
} from './app/[locale]/moderation/review-errors.mjs';

const staffOps = JSON.parse(readFileSync(new URL('../../packages/i18n/staff-ops.json', import.meta.url), 'utf8'));

test('safe auto-lock acquires lease on 409 REVIEW_LOCK_REQUIRED and succeeds on retry', async () => {
  let decideCalls = 0;
  let lockCalls = 0;

  const outcome = await executeReviewDecisionWithAutoLock({
    decide: async () => {
      decideCalls += 1;
      if (decideCalls === 1) {
        return {status: 409, data: {code: 'REVIEW_LOCK_REQUIRED'}};
      }
      return {status: 201, data: {status: 'PUBLISHED'}};
    },
    lock: async () => {
      lockCalls += 1;
      return {status: 201, data: {expiresAt: new Date(Date.now() + 600_000).toISOString()}};
    },
  });

  assert.equal(outcome.ok, true);
  assert.equal(decideCalls, 2);
  assert.equal(lockCalls, 1);
});

test('stops immediately with REVIEW_LOCKED when another moderator holds the lock', async () => {
  let decideCalls = 0;
  let lockCalls = 0;

  const outcome = await executeReviewDecisionWithAutoLock({
    decide: async () => {
      decideCalls += 1;
      return {status: 409, data: {code: 'REVIEW_LOCK_REQUIRED'}};
    },
    lock: async () => {
      lockCalls += 1;
      return {status: 409, data: {code: 'REVIEW_LOCKED'}};
    },
  });

  assert.deepEqual(outcome, {ok: false, errorCode: 'REVIEW_LOCKED'});
  assert.equal(decideCalls, 1);
  assert.equal(lockCalls, 1);
});

test('propagates allowlisted backend error codes after auto-lock succeeds without masking them', async () => {
  for (const code of ['STALE_PROPERTY_VERSION', 'OWNER_NOT_ELIGIBLE', 'LISTING_QUOTA_REACHED', 'PHOTOS_NOT_READY']) {
    let decideCalls = 0;
    const outcome = await executeReviewDecisionWithAutoLock({
      decide: async () => {
        decideCalls += 1;
        if (decideCalls === 1) return {status: 409, data: {code: 'REVIEW_LOCK_REQUIRED'}};
        return {status: 409, data: {code}};
      },
      lock: async () => ({status: 201, data: {expiresAt: new Date().toISOString()}}),
    });

    assert.deepEqual(outcome, {ok: false, errorCode: code});
    assert.equal(decideCalls, 2);
  }
});

test('does not attempt auto-lock for non-lock errors and allowlists unknown error codes', async () => {
  let lockCalls = 0;
  const stale = await executeReviewDecisionWithAutoLock({
    decide: async () => ({status: 409, data: {code: 'STALE_PROPERTY_VERSION'}}),
    lock: async () => {
      lockCalls += 1;
      return {status: 201};
    },
  });
  assert.deepEqual(stale, {ok: false, errorCode: 'STALE_PROPERTY_VERSION'});
  assert.equal(lockCalls, 0);

  assert.equal(extractReviewErrorCode({status: 500, data: {code: 'UNEXPECTED_INTERNAL_ERROR'}}), 'GENERIC_ERROR');
  assert.equal(extractReviewErrorCode(null), 'GENERIC_ERROR');

  assert.equal(
    resolveReviewErrorMessage('INJECTED_CODE', staffOps.ar.reviewErrors, 'fallback'),
    staffOps.ar.reviewErrors.GENERIC_ERROR,
  );
  assert.equal(
    resolveReviewErrorMessage('REASON_REQUIRED', staffOps.ar.reviewErrors, 'fallback'),
    staffOps.ar.reviewErrors.REASON_REQUIRED,
  );
});

test('all allowlisted moderation error codes have non-empty Arabic and English translations', () => {
  for (const code of ALLOWED_REVIEW_ERROR_CODES) {
    assert.equal(typeof staffOps.ar.reviewErrors[code], 'string');
    assert.ok(staffOps.ar.reviewErrors[code].length > 5, `Missing Arabic message for ${code}`);
    assert.equal(typeof staffOps.en.reviewErrors[code], 'string');
    assert.ok(staffOps.en.reviewErrors[code].length > 5, `Missing English message for ${code}`);
  }
});
