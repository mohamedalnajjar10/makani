'use server';

import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {getMe, login, logout, putAdminLocation} from '@makani/api-client';
import {adminLocationInput, referenceId} from '@makani/validation';
import {apiOptions as api, staffCookie, staffOptions, staffOrigin, staffRefresh, writeStaffTokens} from '../commerce/session.mjs';

/** @param {FormData} form @param {string} key */
const value = (form, key) => String(form.get(key) ?? '');

/** @param {unknown} previous @param {FormData} form */
export async function locationAction(previous, form) {
  void previous;
  const origin = await staffOrigin();
  if (!origin) return {status: 'error'};
  const locale = value(form, 'locale') === 'en' ? 'en' : 'ar';
  const jar = await cookies();
  const action = value(form, 'action');

  try {
    if (action === 'login') {
      const session = await login({email: value(form, 'email'), password: value(form, 'password'), platform: 'WEB'}, api);
      if (session.status !== 200) return {status: 'error'};
      const profile = await getMe({...api, headers: {authorization: `Bearer ${session.data.accessToken}`}});
      if (profile.status !== 200 || profile.data.role !== 'ADMIN') {
        await logout({refreshToken: session.data.refreshToken}, api);
        return {status: 'error'};
      }
      await writeStaffTokens(session.data, origin);
    } else if (action === 'logout') {
      const token = jar.get(staffRefresh)?.value;
      if (token) await logout({refreshToken: token}, api);
      jar.delete(staffCookie);
      jar.delete(staffRefresh);
    } else if (action === 'save') {
      const options = await staffOptions();
      if (!options.headers.has('authorization')) return {status: 'error'};
      const kind = value(form, 'kind');
      const latitude = value(form, 'latitude');
      const longitude = value(form, 'longitude');
      if (Boolean(latitude) !== Boolean(longitude)) return {status: 'error'};
      const parent = kind === 'governorate' ? {sortOrder: Number(value(form, 'sortOrder'))}
        : {parentId: Number(value(form, 'parentId'))};
      const extra = kind === 'compound' ? {districtId: Number(value(form, 'districtId')) || null} : {};
      const input = adminLocationInput.safeParse({kind, slug: value(form, 'slug'), nameAr: value(form, 'nameAr'),
        nameEn: value(form, 'nameEn'), active: value(form, 'active') === 'true',
        center: latitude ? {latitude: Number(latitude), longitude: Number(longitude)} : null, ...parent, ...extra});
      const id = referenceId.safeParse(value(form, 'id'));
      if (!input.success || !id.success) return {status: 'error'};
      const result = await putAdminLocation(input.data.kind, String(id.data), input.data,
        options);
      if (result.status !== 200) return {status: 'error'};
    } else {
      return {status: 'error'};
    }
    revalidatePath(`/${locale}/locations`);
  } catch {
    return {status: 'error'};
  }
  if (action === 'login') redirect(`/${locale}/locations`);
  return {status: 'success'};
}
