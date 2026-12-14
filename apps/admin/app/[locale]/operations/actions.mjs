'use server';
import {clearStaffSearchCache,postAdminSearchReindex} from '@makani/api-client';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale @param {FormData} form */
export async function reindex(locale,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/operations/tools`;
  if(!(await staffOrigin())) redirect(path+'?error=1');
  const isCache = form.get('action') === 'cache';
  const result = isCache
    ? await withStaffRetry(options => clearStaffSearchCache(options).catch(() => null))
    : await withStaffRetry(options => postAdminSearchReindex(options).catch(() => null));
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  redirect(path+((result?.status===200||result?.status===201)?'?done=1':'?error=1'));
}
