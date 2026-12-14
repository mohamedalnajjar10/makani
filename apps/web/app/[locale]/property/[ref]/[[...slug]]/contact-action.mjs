'use server';

import {revealContact} from '@makani/api-client';
import {contactInput, favoritePropertyId, idempotencyKey} from '@makani/validation';
import {redirect} from 'next/navigation';
import {authenticatedOptions, protectOrigin, withSessionRetry} from '../../../account/session.mjs';

/** @typedef {{phone?: string, channel?: 'PHONE' | 'WHATSAPP', status?: number}} ContactState */

/**
 * @param {'ar' | 'en'} locale @param {string} propertyId @param {string} key
 * @param {ContactState} _previous @param {FormData} form @returns {Promise<ContactState>}
 */
export async function revealContactAction(locale, propertyId, key, _previous, form) {
  const token = form.get('cf-turnstile-response');
  const input = contactInput.safeParse({channel: form.get('channel'), turnstile: token || undefined});
  if (!input.success || !favoritePropertyId.safeParse(propertyId).success || !idempotencyKey.safeParse(key).success ||
      (locale !== 'ar' && locale !== 'en') || !(await protectOrigin())) return {status: 400};
  const initial = await authenticatedOptions();
  if (!initial.headers.has('authorization')) redirect(`/${locale}/account`);
  const result = await withSessionRetry(options => {
    options.headers.set('idempotency-key', key);
    return revealContact(propertyId, input.data, options);
  }).catch(() => null);
  if (result?.status === 200) return {phone: result.data.phone, channel: input.data.channel};
  return {status: result?.status ?? 503};
}
