'use server';

import {deleteFavorite, putFavorite} from '@makani/api-client';
import {favoritePropertyId} from '@makani/validation';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {protectOrigin, withSessionRetry} from '../account/session.mjs';

/** @param {'ar' | 'en'} locale @param {string} id @param {boolean} saved */
export async function changeFavorite(locale, id, saved) {
  if (!['ar', 'en'].includes(locale) || !favoritePropertyId.safeParse(id).success || !(await protectOrigin())) {
    return {failed: true};
  }
  const operation = saved ? putFavorite : deleteFavorite;
  const response = await withSessionRetry(options => operation(id, options)).catch(() => null);
  if (response?.status === 401) redirect(`/${locale}/account`);
  if (response?.status !== 200) return {failed: true};
  revalidatePath(`/${locale}/favorites`);
  return {failed: false};
}
