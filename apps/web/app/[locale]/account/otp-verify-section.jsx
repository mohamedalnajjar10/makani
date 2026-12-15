'use client';

import {useActionState, useEffect, useState} from 'react';
import messages from '@makani/i18n/messages.json';
import {Button} from '@makani/ui/components/button';
import {OtpGroup6} from '@makani/ui/components/otp-group';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {accountAction} from './actions.mjs';

/**
 * Computes remaining whole seconds until an ISO expiry timestamp.
 * @param {string} expiresAt
 */
function secondsUntil(expiresAt) {
  const target = Date.parse(expiresAt);
  if (!Number.isFinite(target)) return 0;
  return Math.max(0, Math.ceil((target - Date.now()) / 1000));
}

/**
 * @param {import('./actions.mjs').AccountActionState} result
 * @param {typeof messages.ar} dict
 * @param {number} maxSends
 */
function resolveError(result, dict, maxSends) {
  if (result.status !== 'error') return '';
  if (result.reason === 'invalidPhone') return dict.authUi.invalidPhone;
  if (result.reason === 'phoneAlreadyUsed') return dict.authUi.phoneAlreadyUsed;
  if (result.reason === 'invalidOrExpiredCode') return dict.authUi.invalidOrExpiredCode;
  if (result.reason === 'resendLimitReached') return dict.authUi.resendLimitReached.replace('{max}', String(maxSends));
  if (result.code && result.code in dict.apiProblems) {
    return dict.apiProblems[/** @type {keyof typeof dict.apiProblems} */ (result.code)];
  }
  return dict.identity.error;
}

/**
 * Shows the server-provided OTP expiry and the resend and verification limits.
 * @param {{
 *   locale: 'ar' | 'en',
 *   expiresAt: string,
 *   sendCount: number,
 *   siteKey?: string,
 *   maxSends?: number,
 *   maxVerifyTries?: number,
 * }} props
 */
export function OtpVerifySection({
  locale,
  expiresAt,
  sendCount,
  siteKey,
  maxSends = 5,
  maxVerifyTries = 5,
}) {
  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;

  const [remaining, setRemaining] = useState(/** @type {number | null} */ (null));
  const [verifyState, verifySubmit, verifyPending] = useActionState(
    accountAction,
    /** @type {import('./actions.mjs').AccountActionState} */ ({status: 'initial'}),
  );
  const [resendState, resendSubmit, resendPending] = useActionState(
    accountAction,
    /** @type {import('./actions.mjs').AccountActionState} */ ({status: 'initial'}),
  );

  useEffect(() => {
    const update = () => setRemaining(secondsUntil(expiresAt));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const expired = remaining !== null && remaining <= 0;
  const displaySeconds = remaining === null ? '—' : String(expired ? 0 : remaining);
  const limitReached = sendCount >= maxSends;
  const verifyError = resolveError(verifyState, dict, maxSends);
  const resendError = resolveError(resendState, dict, maxSends);

  return (
    <div className="grid gap-4 border-t border-[var(--border)] pt-5">
      {/* Live 60s countdown status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge status={expired ? 'rejected' : 'published'}>
          <span className="font-mono">
            {authUi.otpValidFor.replace('{seconds}', displaySeconds)}
          </span>
        </StatusBadge>
        <span className="text-[12px] text-[var(--muted-foreground)]">
          {authUi.resendAttempts
            .replace('{used}', String(Math.min(sendCount, maxSends)))
            .replace('{max}', String(maxSends))
            .replace('{verifyMax}', String(maxVerifyTries))}
        </span>
      </div>

      {!expired && sendCount > 1 && (
        <p
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2 text-[12px] font-medium text-[var(--status-published-fg)]"
        >
          {authUi.otpResentSuccess}
        </p>
      )}

      {expired && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-changes-border)] bg-[var(--status-changes-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-changes-fg)]"
        >
          {authUi.otpExpired}
        </p>
      )}

      {/* Verify 6-digit OTP Form */}
      <form action={verifySubmit} className="grid gap-3">
        <input type="hidden" name="action" value="verifyPhone" />
        <input type="hidden" name="locale" value={locale} />
        <OtpGroup6
          label={copy.code}
          name="code"
          deliveryNotice={authUi.otpDeliveryNotice}
          hint={authUi.otpHint}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="whatsapp"
            size="lg"
            loading={verifyPending}
            disabled={expired}
            className="w-fit"
          >
            {copy.verifyPhone}
          </Button>
        </div>
        {verifyState.status === 'error' && (
          <p
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-rejected-fg)]"
          >
            {verifyError}
          </p>
        )}
        {verifyState.status === 'success' && (
          <p
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-published-fg)]"
          >
            {copy.success}
          </p>
        )}
      </form>

      {/* Resend Code Form (enabled after 60s countdown until hourly cap) */}
      <form action={resendSubmit} className="grid gap-2 border-t border-[var(--border)]/70 pt-3">
        {siteKey && <div className="cf-turnstile" data-sitekey={siteKey} data-action="verify-phone" />}
        <input type="hidden" name="action" value="resendPhone" />
        <input type="hidden" name="locale" value={locale} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="submit"
            variant={expired && !limitReached ? 'secondary' : 'outline'}
            size="md"
            loading={resendPending}
            disabled={!expired || limitReached}
            className="w-fit"
          >
            {expired
              ? authUi.resendCode
              : authUi.resendIn.replace('{seconds}', displaySeconds)}
          </Button>
        </div>
        {limitReached && expired && (
          <p
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2 text-[12px] font-medium text-[var(--status-rejected-fg)]"
          >
            {authUi.resendLimitReached.replace('{max}', String(maxSends))}
          </p>
        )}
        {resendState.status === 'error' && (
          <p
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2 text-[12px] font-medium text-[var(--status-rejected-fg)]"
          >
            {resendError}
          </p>
        )}
        {resendState.status === 'success' && (
          <p
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2 text-[12px] font-medium text-[var(--status-published-fg)]"
          >
            {authUi.otpResentSuccess}
          </p>
        )}
      </form>
    </div>
  );
}
