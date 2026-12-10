'use server';

import {featureMyProperty} from '@makani/api-client';
import {featureRequest,idempotencyKey,viewingId} from '@makani/validation';
import {redirect} from 'next/navigation';
import {authenticatedOptions,protectOrigin} from '../../account/session.mjs';

/** @param {'ar'|'en'} locale @param {string} key @param {FormData} form */
export async function useFeatureCredit(locale,key,form) {
  const path=locale==='en'?'/en/lister/plans':'/ar/lister/plans';
  const id=viewingId.safeParse(form.get('property'));
  const input=featureRequest.safeParse({days:Number(form.get('days'))});
  if(!id.success||!input.success||!idempotencyKey.safeParse(key).success||!(await protectOrigin())) redirect(path+'?error=1');
  const options=await authenticatedOptions();
  options.headers.set('idempotency-key',key);
  const result=await featureMyProperty(id.data,input.data,options).catch(()=>null);
  redirect(path+(result?.status===201?'?featured=1':'?error=1'));
}
