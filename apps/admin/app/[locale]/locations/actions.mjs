'use server';

import {cookies, headers} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {getMe, login, logout, putAdminLocation} from '@makani/api-client';
import {adminLocationInput, referenceId} from '@makani/validation';
import {staffCookie} from '../commerce/session.mjs';

/** @param {FormData} form @param {string} key */
const value = (form, key) => String(form.get(key) ?? '');

/** @param {unknown} previous @param {FormData} form */
export async function locationAction(previous, form) {
  void previous;
  const request = await headers();
  const host = request.get('host');
  const origin = process.env.MAKANI_ADMIN_ORIGIN || (host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? `http://${host}` : '');
  if (!origin || request.get('origin') !== origin) return {status: 'error'};
  const api = {baseUrl: process.env.MAKANI_API_URL || 'http://127.0.0.1:3002', cache: /** @type {const} */ ('no-store')};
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
      const scope = {httpOnly: true, sameSite: /** @type {const} */ ('lax'), secure: origin.startsWith('https://'),
        path: `/${locale}/locations`, maxAge: 15 * 60};
      jar.set('makani_admin_access', session.data.accessToken, scope);
      jar.set('makani_admin_refresh', session.data.refreshToken, scope);
    } else if (action === 'logout') {
      const token = jar.get('makani_admin_refresh')?.value;
      if (token) await logout({refreshToken: token}, api);
      for (const name of ['makani_admin_access', 'makani_admin_refresh']) {
        jar.set(name, '', {path: `/${locale}/locations`, maxAge: 0});
      }
    } else if (action === 'save') {
      const token = jar.get(staffCookie)?.value ?? jar.get('makani_admin_access')?.value;
      if (!token) return {status: 'error'};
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
        {...api, headers: {authorization: `Bearer ${token}`}});
      if (result.status !== 200) return {status: 'error'};
    } else {
      return {status: 'error'};
    }
    revalidatePath(`/${locale}/locations`);
    return {status: 'success'};
  } catch {
    return {status: 'error'};
  }
}
