import {randomUUID} from 'node:crypto';
import copy from '@makani/i18n/viewings.json';
import {buttonClasses} from '@makani/ui/components/button';
import {submitViewing} from './actions.mjs';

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
      <form action={submitViewing.bind(null,locale,propertyId,randomUUID())} className="mt-3 grid gap-3">
        <ViewingSlotsFields locale={locale} />
        <label className="grid gap-1">{labels.contact}
          <input className={input} type="tel" name="phone" dir="ltr" pattern="[+]20(10|11|12|15)[0-9]{8}" required placeholder="+20" />
        </label>
        <label className="grid gap-1">{labels.note}<textarea className={input} name="message" maxLength={500} /></label>
        <button className={buttonClasses()} type="submit">{labels.request}</button>
      </form>
    </details>
  );
}

/** @param {'ar'|'en'} locale @param {string} value */
export function formatViewingTime(locale,value) {
  return new Intl.DateTimeFormat(locale,{timeZone:'Africa/Cairo',dateStyle:'long',timeStyle:'short'}).format(new Date(value));
}
