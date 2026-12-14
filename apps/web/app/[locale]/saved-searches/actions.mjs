'use server';

import {createSavedSearch, deleteSavedSearch, patchSavedSearch} from '@makani/api-client';
import {savedSearchFilters, savedSearchId, savedSearchKey, savedSearchPatch, savedSearchSettings} from '@makani/validation';
import {redirect} from 'next/navigation';
import {protectOrigin, withSessionRetry} from '../account/session.mjs';

/** @param {FormData} form */
function readPreferences(form) {
  return {name: form.get('name'), frequency: form.get('frequency'),
    notifyPriceDrops: form.has('notifyPriceDrops'), active: form.has('active')};
}

/** @param {'ar' | 'en'} locale @param {number | undefined} status @param {number} expected */
function afterUpdate(locale, status, expected) {
  if (status === 401) redirect(`/${locale}/account`);
  redirect(`/${locale}/saved-searches${status === expected ? '' : '?error=1'}`);
}

/** @param {'ar' | 'en'} locale @param {Record<string, unknown>} filters @param {string} key @param {FormData} form */
export async function saveSearch(locale, filters, key, form) {
  if (locale !== 'ar' && locale !== 'en') redirect('/ar/saved-searches?error=1');
  const normalized = savedSearchFilters.safeParse(filters);
  const input = normalized.success && savedSearchSettings.safeParse({...readPreferences(form), locale, filters: normalized.data});
  if (!input || !input.success || !savedSearchKey.safeParse(key).success || !(await protectOrigin())) {
    afterUpdate(locale, 400, 201);
    return;
  }
  const result = await withSessionRetry(options => {
    options.headers.set('idempotency-key', key);
    return createSavedSearch(input.data, options);
  }).catch(() => null);
  afterUpdate(locale, result?.status, 201);
}

/** @param {'ar' | 'en'} locale @param {string} id @param {FormData} form */
export async function changeSavedSearch(locale, id, form) {
  if (locale !== 'ar' && locale !== 'en') redirect('/ar/saved-searches?error=1');
  if (!savedSearchId.safeParse(id).success || !(await protectOrigin())) {
    afterUpdate(locale, 400, 200);
    return;
  }
  if (form.get('operation') === 'delete') {
    const result = await withSessionRetry(options => deleteSavedSearch(id, options)).catch(() => null);
    afterUpdate(locale, result?.status, 200);
    return;
  }
  const input = savedSearchPatch.safeParse(readPreferences(form));
  if (!input.success) return afterUpdate(locale, 400, 200);
  const result = await withSessionRetry(options => patchSavedSearch(id, input.data, options)).catch(() => null);
  afterUpdate(locale, result?.status, 200);
}
