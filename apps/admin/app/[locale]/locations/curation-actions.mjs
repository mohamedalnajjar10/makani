'use server';

import {addStaffLocationAlias,mergeStaffLocation} from '@makani/api-client';
import {locationAliasInput,locationMergeInput} from '@makani/validation';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale @param {FormData} form */
export async function curateLocation(locale,form) {
  const path=locale==='en'?'/en/locations':'/ar/locations';
  if(!(await staffOrigin())) redirect(path+'?error=1');
  let result;
  if(form.get('action')==='merge') {
    const input=locationMergeInput.safeParse({kind:form.get('kind'),source:Number(form.get('source')),target:Number(form.get('target'))});
    if(input.success) result=await withStaffRetry(options=>mergeStaffLocation(input.data,options).catch(()=>null));
  } else if(form.get('action')==='alias') {
    const input=locationAliasInput.safeParse({kind:form.get('kind'),id:Number(form.get('id')),alias:form.get('alias'),
      locale:form.get('language'),aliasKind:form.get('aliasKind')});
    if(input.success) result=await withStaffRetry(options=>addStaffLocationAlias(input.data,options).catch(()=>null));
  }
  redirect(path+(result?.status===201?'?done=1':result?.status===409?'?conflict=1':'?error=1'));
}
