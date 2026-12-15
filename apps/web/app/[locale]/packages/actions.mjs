'use server';

import {submitPlanRequest,submitCompoundLead} from '@makani/api-client';
import {compoundId,compoundLeadInput,idempotencyKey,parseEgyptPhone,planRequestInput} from '@makani/validation';
import {redirect} from 'next/navigation';
import {apiOptions,forwardedHeaders,protectOrigin,withSessionRetry} from '../account/session.mjs';

/** @param {'ar'|'en'} locale @param {string} planId @param {string} key @param {FormData} form */
export async function sendPlanRequest(locale,planId,key,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/packages?error=1');
  const parsedPhone=parseEgyptPhone(form.get('phone'));
  if (!parsedPhone.ok) redirect(`/${locale}/packages?error=phone`);
  const input=planRequestInput.safeParse({planId,phone:parsedPhone.value,agency:form.get('agency')||undefined,
    note:form.get('note')||undefined,propertyId:form.get('propertyId')||undefined});
  if (!input.success || !idempotencyKey.safeParse(key).success || !(await protectOrigin())) redirect(`/${locale}/packages?error=1`);
  const result=await withSessionRetry(options=>{
    options.headers.set('idempotency-key',key);
    return submitPlanRequest(input.data,options);
  }).catch(()=>null);
  if (result?.status===401 || result?.status===403) redirect(`/${locale}/account`);
  redirect(result?.status===201?`/${locale}/lister/plans?sent=1`:`/${locale}/packages?error=1`);
}

/** @param {'ar'|'en'} locale @param {number} id @param {string} slug @param {string} key @param {FormData} form */
export async function sendConsultation(locale,id,slug,key,form) {
  if ((locale!=='ar' && locale!=='en') || !/^[a-z0-9-]+$/.test(slug)) redirect('/ar');
  const path=`/${locale}/compounds/${slug}`;
  const parsedPhone=parseEgyptPhone(form.get('phone'));
  if (!parsedPhone.ok) redirect(path+'?error=phone');
  const input=compoundLeadInput.safeParse({fullName:form.get('name'),phone:parsedPhone.value,purpose:form.get('purpose'),
    budgetEgp:form.get('budget')||undefined,unitType:form.get('unit')});
  if (!input.success || !compoundId.safeParse(id).success || !idempotencyKey.safeParse(key).success || !(await protectOrigin())) redirect(path+'?error=1');
  const result=await submitCompoundLead(String(id),input.data,{...apiOptions,headers:await forwardedHeaders({'idempotency-key':key})}).catch(()=>null);
  redirect(path+(result?.status===201?'?sent=1':'?error=1'));
}
