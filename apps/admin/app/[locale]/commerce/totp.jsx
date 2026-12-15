'use client';

import {useActionState} from 'react';
import copy from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {adminFieldClass, adminLabelClass, AdminNotice} from '../../../components/admin-ui.jsx';
import {enrollStaffFactor, verifyStaffFactor} from './actions.mjs';

/** @param {{locale: 'ar' | 'en', enrolled: boolean}} props */
export function StaffSecondFactor({locale, enrolled}) {
  const labels = copy[locale];
  const [setup, enroll, creating] = useActionState(enrollStaffFactor, {});
  const [check, verify, verifying] = useActionState(verifyStaffFactor.bind(null, locale), {});

  return (
    <Card className="grid gap-4 border-[var(--primary)]/30 p-6">
      <h2 className="text-[18px] font-bold text-[var(--foreground)]">{labels.twoFactor}</h2>
      {!enrolled && !setup.secret && (
        <form action={enroll}>
          <button type="submit" disabled={creating} className={buttonClasses({variant: 'primary'})}>
            {labels.setupFactor}
          </button>
        </form>
      )}
      {setup.secret && (
        <div className="grid gap-2">
          <p className="text-[14px] text-[var(--muted-foreground)]">{labels.factorInstructions}</p>
          <code dir="ltr" className="w-fit select-all rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--muted)] px-3 py-2 font-mono text-[14px]">
            {setup.secret}
          </code>
        </div>
      )}
      {(enrolled || setup.secret) && (
        <form action={verify} className="grid max-w-sm gap-3.5">
          <label className={adminLabelClass}>
            {labels.otp}
            <input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
              dir="ltr"
              className={adminFieldClass}
            />
          </label>
          <button type="submit" disabled={verifying} className={buttonClasses({variant: 'primary', className: 'w-fit'})}>
            {labels.verifyFactor}
          </button>
        </form>
      )}
      {(setup.error || check.error) && <AdminNotice tone="error">{labels.error}</AdminNotice>}
    </Card>
  );
}
