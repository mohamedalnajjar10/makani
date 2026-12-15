'use client';

import {useActionState} from 'react';
import messages from '@makani/i18n/messages.json';
import {Button} from '@makani/ui/components/button';
import {accountAction} from './actions.mjs';

/**
 * @param {{
 *   locale: 'ar' | 'en',
 *   action: string,
 *   label: string,
 *   title?: string,
 *   subtitle?: string,
 *   variant?: 'primary' | 'secondary' | 'outline' | 'whatsapp' | 'destructive' | 'ghost' | 'inverse',
 *   size?: 'sm' | 'md' | 'lg',
 *   fullWidth?: boolean,
 *   bare?: boolean,
 *   returnUrl?: string | null,
 *   successFooter?: import('react').ReactNode,
 *   children?: import('react').ReactNode,
 * }} props
 */
export function AccountForm({
  locale,
  action,
  label,
  title,
  subtitle,
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  bare = false,
  returnUrl = null,
  successFooter = null,
  children,
}) {
  const [result, submit, pending] = useActionState(
    accountAction,
    /** @type {import('./actions.mjs').AccountActionState} */ ({status: 'initial'}),
  );
  const dict = messages[locale];
  const copy = dict.identity;
  const errorText = result.status === 'error'
    ? (result.reason === 'invalidPhone'
      ? dict.authUi.invalidPhone
      : result.reason === 'phoneAlreadyUsed'
        ? dict.authUi.phoneAlreadyUsed
        : result.reason === 'invalidOrExpiredCode'
          ? dict.authUi.invalidOrExpiredCode
          : result.reason === 'resendLimitReached'
            ? dict.authUi.resendLimitReached.replace('{max}', '5')
            : (result.code && result.code in dict.apiProblems
              ? dict.apiProblems[/** @type {keyof typeof dict.apiProblems} */ (result.code)]
              : copy.error))
    : '';

  return (
    <form
      action={submit}
      className={
        bare
          ? 'grid gap-3'
          : 'grid gap-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)]'
      }
    >
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="locale" value={locale} />
      {returnUrl && <input type="hidden" name="returnUrl" value={returnUrl} />}
      {(title || subtitle) && (
        <div className="grid gap-1">
          {title && <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{title}</h2>}
          {subtitle && <p className="text-[13px] leading-[1.5] text-[var(--muted-foreground)]">{subtitle}</p>}
        </div>
      )}
      {children}
      <Button
        type="submit"
        variant={variant}
        size={size}
        loading={pending}
        className={fullWidth ? 'w-full' : 'w-fit'}
      >
        {label}
      </Button>
      {result.status === 'error' && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-rejected-fg)]"
        >
          {errorText}
        </p>
      )}
      {result.status === 'success' && (
        <div className="grid gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-published-fg)]">
          <p role="status">{copy.success}</p>
          {successFooter}
        </div>
      )}
    </form>
  );
}
