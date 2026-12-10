'use server';

import {
  cancelViewingRequest, confirmViewingRequest, createViewingRequest, declineViewingRequest, proposeViewingSlots,
} from '@makani/api-client';
import {idempotencyKey, viewingCancel, viewingConfirm, viewingCreate, viewingDecline, viewingId, viewingPropose} from '@makani/validation';
import {redirect} from 'next/navigation';
import {authenticatedOptions, protectOrigin} from '../account/session.mjs';

const clock = new Intl.DateTimeFormat('sv-SE', {timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short'});
const offset = new Intl.DateTimeFormat('en', {timeZone:'Africa/Cairo',timeZoneName:'longOffset'});

/** @param {FormData} form */
function slotsInCairo(form) {
  return form.getAll('startsAt').filter(Boolean).map(raw => {
    if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return '';
    const utc = Date.parse(raw + ':00Z');
    if (!Number.isFinite(utc)) return '';
    for (const day of [-1,1]) {
      const part = offset.formatToParts(new Date(utc + day*86400000)).find(item=>item.type==='timeZoneName');
      /** @type {Date} */
      const candidate = new Date(raw + ':00' + (part?.value.slice(3) || 'Z'));
      if (clock.format(candidate).replace(' ','T')===raw) return candidate.toISOString();
    }
    return '';
  });
}

/** @param {'ar'|'en'} locale @param {string} propertyId @param {string} key @param {FormData} form */
export async function submitViewing(locale,propertyId,key,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/viewings?error=1');
  const input=viewingCreate.safeParse({contactPhone:form.get('phone'),message:form.get('message')||undefined,slots:slotsInCairo(form)});
  if (!input.success || !viewingId.safeParse(propertyId).success || !idempotencyKey.safeParse(key).success || !(await protectOrigin())) {
    redirect(`/${locale}/viewings?error=1`);
  }
  const options=await authenticatedOptions();
  options.headers.set('idempotency-key',key);
  const result=await createViewingRequest(propertyId,input.data,options).catch(()=>null);
  if (result?.status===401) redirect(`/${locale}/account`);
  if (result?.status!==201) redirect(`/${locale}/viewings?error=1`);
  redirect(`/${locale}/viewings/${result.data.id}`);
}

/** @param {'ar'|'en'} locale @param {string} id @param {number} version @param {FormData} form */
export async function updateViewing(locale,id,version,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/viewings?error=1');
  if (!viewingId.safeParse(id).success || !(await protectOrigin())) redirect(`/${locale}/viewings?error=1`);
  const path=`/${locale}/viewings/${id}`;
  const options=await authenticatedOptions();
  let response;
  switch (form.get('action')) {
    case 'confirm': {
      const data=viewingConfirm.safeParse({version,slotId:form.get('slotId')});
      if (data.success) response=await confirmViewingRequest(id,data.data,options).catch(()=>null);
      break;
    }
    case 'propose': {
      const data=viewingPropose.safeParse({version,slots:slotsInCairo(form)});
      if (data.success) response=await proposeViewingSlots(id,data.data,options).catch(()=>null);
      break;
    }
    case 'cancel': {
      const data=viewingCancel.safeParse({version,reason:form.get('reason')});
      if (data.success) response=await cancelViewingRequest(id,data.data,options).catch(()=>null);
      break;
    }
    case 'decline': {
      const data=viewingDecline.safeParse({version});
      if (data.success) response=await declineViewingRequest(id,data.data,options).catch(()=>null);
      break;
    }
  }
  if (response?.status===401) redirect(`/${locale}/account`);
  redirect(path+(response?.status===200?'':'?error=1'));
}
