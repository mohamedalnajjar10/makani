'use client';

import {useActionState,useState} from 'react';
import {reportReason} from '@makani/validation';
import copy from '@makani/i18n/reporting.json';
import {Button} from '@makani/ui/components/button';
import {linkClasses} from '@makani/ui/components/link';
import {reportListing,trackLead} from './reporting-actions.mjs';

/** @param {{locale:'ar'|'en',propertyId:string,publicUrl:string}} props */
export function ReportingControls({locale,propertyId,publicUrl}) {
  const labels=copy[locale];
  const [state,action,pending]=useActionState(reportListing.bind(null,propertyId),{});
  const [copied,setCopied]=useState(false);
  return <div className="grid gap-2">
    <details>
      <summary className={linkClasses({variant: 'inline', className: 'text-[14px]'})}>{labels.report}</summary>
      <form action={action} className="mt-2 grid gap-2">
        <label className="grid gap-1">{labels.reason}<select name="reason" className="rounded-md border border-[var(--input)] bg-[var(--background)] p-2">
          {reportReason.options.map(reason=><option key={reason} value={reason}>{labels.reportReasons[reason]}</option>)}
        </select></label>
        <label className="grid gap-1">{labels.details}<textarea name="details" maxLength={500} className="rounded-md border border-[var(--input)] bg-[var(--background)] p-2" /></label>
        <Button type="submit" variant="secondary" size="sm" loading={pending} className="w-fit">{labels.report}</Button>
        {state.status!==undefined && <p role="status">{state.status?labels.sent:labels.error}</p>}
      </form>
    </details>
    <Button type="button" variant="ghost" size="sm" className="w-fit px-2" onClick={async()=>{
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(publicUrl);
          setCopied(true);
        }
      } catch {
        // Ignore clipboard errors in restricted or non-HTTPS contexts
      }
      const actionId = typeof crypto?.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      void trackLead(propertyId,'SHARE',actionId);
    }}>{copied?labels.copied:labels.share}</Button>
  </div>;
}
