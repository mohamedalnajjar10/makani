'use client';

import {useActionState} from 'react';
import copy from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {enrollStaffFactor,verifyStaffFactor} from './actions.mjs';

/** @param {{locale:'ar'|'en',enrolled:boolean}} props */
export function StaffSecondFactor({locale,enrolled}) {
  const labels=copy[locale];
  const [setup,enroll,creating]=useActionState(enrollStaffFactor,{});
  const [check,verify,verifying]=useActionState(verifyStaffFactor.bind(null,locale),{});
  return <section className="grid gap-3 rounded-md border p-5">
    <h2 className="text-lg font-bold">{labels.twoFactor}</h2>
    {!enrolled&&!setup.secret&&<form action={enroll}>
      <button type="submit" disabled={creating} className={buttonClasses()}>{labels.setupFactor}</button>
    </form>}
    {setup.secret&&<>
      <p>{labels.factorInstructions}</p>
      <code dir="ltr" className="w-fit select-all rounded-md bg-[var(--muted)] p-2">{setup.secret}</code>
    </>}
    {(enrolled||setup.secret)&&<form action={verify} className="grid gap-3">
      <label className="grid gap-1">{labels.otp}<input name="code" type="text" inputMode="numeric"
        autoComplete="one-time-code" pattern="[0-9]{6}" required className="rounded-md border p-2" /></label>
      <button type="submit" disabled={verifying} className={buttonClasses({className:'w-fit'})}>{labels.verifyFactor}</button>
    </form>}
    {(setup.error||check.error)&&<p role="alert">{labels.error}</p>}
  </section>;
}
