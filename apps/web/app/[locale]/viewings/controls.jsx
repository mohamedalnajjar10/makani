import {randomUUID} from 'node:crypto';
import copy from '@makani/i18n/viewings.json';
import {RequestViewingForm} from './request-form.jsx';

const input = 'rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2';

/** @param {{locale: 'ar'|'en'}} props */
export function ViewingSlotsFields({locale}) {
  const labels=copy[locale];
  return (
    <fieldset className="grid gap-2">
      <legend>{labels.schedule} · {labels.timezone}</legend>
      {[0,1,2].map(index=>(
        <input key={index} aria-label={`${labels.schedule} ${index+1}`} className={input} name="startsAt" type="datetime-local" required={index===0} />
      ))}
    </fieldset>
  );
}

/** @param {{locale:'ar'|'en',propertyId:string}} props */
export function RequestViewing({locale,propertyId}) {
  const labels=copy[locale];
  return (
    <details className="rounded-md border border-[var(--border)] p-3">
      <summary className="cursor-pointer font-semibold">{labels.request}</summary>
      <RequestViewingForm locale={locale} propertyId={propertyId} operationKey={randomUUID()} />
    </details>
  );
}

/** @param {'ar'|'en'} locale @param {string} value */
export function formatViewingTime(locale,value) {
  return new Intl.DateTimeFormat(locale,{timeZone:'Africa/Cairo',dateStyle:'long',timeStyle:'short'}).format(new Date(value));
}
