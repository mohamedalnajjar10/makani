'use client';

import {useActionState, useState} from 'react';
import {parseEgyptPhone} from '@makani/validation';
import copy from '@makani/i18n/viewings.json';
import messages from '@makani/i18n/messages.json';
import {Button} from '@makani/ui/components/button';
import {submitViewingState} from './actions.mjs';

const input = 'rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2';

/**
 * Interactive viewing request form accepting natural Egyptian mobile numbers (`010...`, `011...`,
 * `012...`, `015...`, `20...`, `+20...`, spaces/dashes, Arabic numerals) and normalizing to E.164.
 * Preserves entered slots, phone, and note if validation fails so users can fix typos seamlessly.
 * @param {{locale: 'ar' | 'en', propertyId: string, operationKey: string}} props
 */
export function RequestViewingForm({locale, propertyId, operationKey}) {
  const labels = copy[locale];
  const authUi = messages[locale].authUi;
  const [slots, setSlots] = useState(['', '', '']);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [clientError, setClientError] = useState(/** @type {string | null} */ (null));
  const [state, dispatch, pending] = useActionState(
    /** @param {import('./actions.mjs').ViewingRequestState} previous @param {FormData} form */
    async (previous, form) => {
      const parsed = parseEgyptPhone(form.get('phone'));
      if (!parsed.ok) {
        setClientError(authUi.invalidPhone);
        return /** @type {import('./actions.mjs').ViewingRequestState} */ ({status: 'error', reason: 'invalidPhone'});
      }
      setClientError(null);
      form.set('phone', parsed.value);
      return submitViewingState(locale, propertyId, operationKey, previous, form);
    },
    /** @type {import('./actions.mjs').ViewingRequestState} */ ({status: 'initial'}),
  );

  const errorMessage = clientError
    || (state.status === 'error'
      ? (state.reason === 'invalidPhone' ? authUi.invalidPhone : labels.error)
      : null);

  return (
    <form action={dispatch} className="mt-3 grid gap-3">
      <fieldset className="grid gap-2">
        <legend>{labels.schedule} · {labels.timezone}</legend>
        {slots.map((slotValue, index) => (
          <input
            key={index}
            aria-label={`${labels.schedule} ${index + 1}`}
            className={input}
            name="startsAt"
            type="datetime-local"
            required={index === 0}
            value={slotValue}
            onChange={event => {
              const nextValue = event.target.value;
              setSlots(prev => prev.map((item, i) => (i === index ? nextValue : item)));
            }}
          />
        ))}
      </fieldset>
      <label className="grid gap-1">
        {labels.contact}
        <input
          className={input}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          name="phone"
          dir="ltr"
          required
          placeholder="01012345678"
          value={phone}
          onChange={event => {
            setPhone(event.target.value);
            if (clientError) setClientError(null);
          }}
        />
        <span className="text-[12px] text-[var(--muted-foreground)]">{authUi.phoneHint}</span>
      </label>
      <label className="grid gap-1">
        {labels.note}
        <textarea
          className={input}
          name="message"
          maxLength={500}
          value={message}
          onChange={event => setMessage(event.target.value)}
        />
      </label>
      <Button type="submit" variant="primary" loading={pending}>{labels.request}</Button>
      {errorMessage && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3 py-2 text-[13px] font-medium text-[var(--status-rejected-fg)]"
        >
          {errorMessage}
        </p>
      )}
    </form>
  );
}
