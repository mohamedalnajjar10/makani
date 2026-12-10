'use server';
import {postAdminSearchReindex} from '@makani/api-client';
import {redirect} from 'next/navigation';
import {staffOptions,staffOrigin} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale */
export async function reindex(locale) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/operations/tools`;
  if(!(await staffOrigin())) redirect(path+'?error=1');
  const result=await postAdminSearchReindex(await staffOptions()).catch(()=>null);
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}
