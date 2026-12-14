'use client';

import {useActionState} from 'react';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {revealContactAction} from './contact-action.mjs';
import {trackLead} from './reporting-actions.mjs';

/** @param {{locale: 'ar' | 'en', propertyId: string, operationKey: string, refCode: string, publicUrl: string, siteKey?: string}} props */
export function ContactControls({locale, propertyId, operationKey, refCode, publicUrl, siteKey}) {
  const copy = messages[locale].contact;
  const [state, action, pending] = useActionState(
    /** @param {import('./contact-action.mjs').ContactState} previous @param {FormData} data */
    async (previous, data) => revealContactAction(locale, propertyId, operationKey, previous, data), {},
  );
  if (state.phone) {
    const draft = copy.whatsAppMessage.replace('{ref}', refCode).replace('{url}', publicUrl);
    const waDigits = state.phone.replace(/^\+/, '').replace(/\D/g, '');
    const nextActionId = () => (typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    return (
      <div className="flex flex-wrap gap-2" aria-live="polite">
        <a dir="ltr" href={`tel:${state.phone}`} onClick={()=>void trackLead(propertyId,'CALL_CLICK',nextActionId())} className={buttonClasses({variant: 'primary'})}>{state.phone}</a>
        <a href={`https://wa.me/${waDigits}?text=${encodeURIComponent(draft)}`} target="_blank" rel="noopener noreferrer" onClick={()=>void trackLead(propertyId,'WHATSAPP_CLICK',nextActionId())}
          className={buttonClasses({variant: 'whatsapp'})}>{copy.whatsApp}</a>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-3">
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />}
      {siteKey && <div className="cf-turnstile" data-sitekey={siteKey} data-action="reveal-contact" />}
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="channel" value="PHONE" disabled={pending} className={buttonClasses({variant: 'primary'})}>{copy.reveal}</button>
        <button type="submit" name="channel" value="WHATSAPP" disabled={pending} className={buttonClasses({variant: 'whatsapp'})}>{copy.whatsApp}</button>
      </div>
      {state.status && <p role="alert" className="text-sm">{state.status === 429 ? copy.limit : copy.error}</p>}
    </form>
  );
}
