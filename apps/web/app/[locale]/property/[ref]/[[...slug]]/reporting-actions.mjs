'use server';

import {recordLeadAction,reportProperty} from '@makani/api-client';
import {leadInput,reportInput,viewingId} from '@makani/validation';
import {protectOrigin,withSessionRetry} from '../../../account/session.mjs';

/** @param {string} propertyId @param {{status?:boolean}} _previous @param {FormData} body @returns {Promise<{status?:boolean}>} */
export async function reportListing(propertyId,_previous,body) {
  const input=reportInput.safeParse({reason:body.get('reason'),details:body.get('details')||undefined});
  if (!input.success || !viewingId.safeParse(propertyId).success || !(await protectOrigin())) return {status:false};
  const result=await withSessionRetry(options=>reportProperty(propertyId,input.data,options)).catch(()=>null);
  return {status:result?.status===201};
}

/** @param {string} propertyId @param {string} type @param {string} actionId */
export async function trackLead(propertyId,type,actionId) {
  const input=leadInput.safeParse({type,actionId});
  if (!input.success || !viewingId.safeParse(propertyId).success || !(await protectOrigin())) return;
  await withSessionRetry(options=>recordLeadAction(propertyId,input.data,options)).catch(()=>null);
}
