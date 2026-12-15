'use server';

import {
  cancelViewingRequest, confirmViewingRequest, createViewingRequest, declineViewingRequest, proposeViewingSlots,
} from '@makani/api-client';
import {
  idempotencyKey, parseEgyptPhone, viewingCancel, viewingConfirm, viewingCreate, viewingDecline, viewingId, viewingPropose,
} from '@makani/validation';
import {redirect} from 'next/navigation';
import {cairoDateTimeToIso} from '@makani/ui/lib/cairo-time';
import {protectOrigin, withSessionRetry} from '../account/session.mjs';

/** @typedef {{status: 'initial' | 'error', reason?: 'invalidPhone' | 'invalidInput' | 'submitFailed'}} ViewingRequestState */

/** @param {FormData} form */
function slotsInCairo(form) {
  return form.getAll('startsAt').filter(Boolean).map(cairoDateTimeToIso);
}

/**
 * Form-action variant used by `RequestViewingForm` so invalid phone numbers or slots
 * render a clear inline error message without losing form context.
 * @param {'ar'|'en'} locale @param {string} propertyId @param {string} key
 * @param {ViewingRequestState} _previous @param {FormData} form
 * @returns {Promise<ViewingRequestState>}
 */
export async function submitViewingState(locale, propertyId, key, _previous, form) {
  if (locale !== 'ar' && locale !== 'en') return {status: 'error', reason: 'invalidInput'};
  if (!viewingId.safeParse(propertyId).success || !idempotencyKey.safeParse(key).success || !(await protectOrigin())) {
    return {status: 'error', reason: 'invalidInput'};
  }
  const phone = parseEgyptPhone(form.get('phone'));
  if (!phone.ok) return {status: 'error', reason: 'invalidPhone'};
  const input = viewingCreate.safeParse({
    contactPhone: phone.value,
    message: form.get('message') || undefined,
    slots: slotsInCairo(form),
  });
  if (!input.success) return {status: 'error', reason: 'invalidInput'};
  const result = await withSessionRetry(options => {
    options.headers.set('idempotency-key', key);
    return createViewingRequest(propertyId, input.data, options);
  }).catch(() => null);
  if (result?.status === 401) redirect(`/${locale}/account`);
  if (result?.status !== 201) return {status: 'error', reason: 'submitFailed'};
  redirect(`/${locale}/viewings/${result.data.id}`);
}

/** @param {'ar'|'en'} locale @param {string} propertyId @param {string} key @param {FormData} form */
export async function submitViewing(locale,propertyId,key,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/viewings?error=1');
  const input=viewingCreate.safeParse({contactPhone:form.get('phone'),message:form.get('message')||undefined,slots:slotsInCairo(form)});
  if (!input.success || !viewingId.safeParse(propertyId).success || !idempotencyKey.safeParse(key).success || !(await protectOrigin())) {
    redirect(`/${locale}/viewings?error=1`);
  }
  const result=await withSessionRetry(options=>{
    options.headers.set('idempotency-key',key);
    return createViewingRequest(propertyId,input.data,options);
  }).catch(()=>null);
  if (result?.status===401) redirect(`/${locale}/account`);
  if (result?.status!==201) redirect(`/${locale}/viewings?error=1`);
  redirect(`/${locale}/viewings/${result.data.id}`);
}

/** @param {'ar'|'en'} locale @param {string} id @param {number} version @param {FormData} form */
export async function updateViewing(locale,id,version,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/viewings?error=1');
  if (!viewingId.safeParse(id).success || !(await protectOrigin())) redirect(`/${locale}/viewings?error=1`);
  const path=`/${locale}/viewings/${id}`;
  let response;
  switch (form.get('action')) {
    case 'confirm': {
      const data=viewingConfirm.safeParse({version,slotId:form.get('slotId')});
      if (data.success) response=await withSessionRetry(options=>confirmViewingRequest(id,data.data,options)).catch(()=>null);
      break;
    }
    case 'propose': {
      const data=viewingPropose.safeParse({version,slots:slotsInCairo(form)});
      if (data.success) response=await withSessionRetry(options=>proposeViewingSlots(id,data.data,options)).catch(()=>null);
      break;
    }
    case 'cancel': {
      const data=viewingCancel.safeParse({version,reason:form.get('reason')});
      if (data.success) response=await withSessionRetry(options=>cancelViewingRequest(id,data.data,options)).catch(()=>null);
      break;
    }
    case 'decline': {
      const data=viewingDecline.safeParse({version});
      if (data.success) response=await withSessionRetry(options=>declineViewingRequest(id,data.data,options)).catch(()=>null);
      break;
    }
  }
  if (response?.status===401) redirect(`/${locale}/account`);
  redirect(path+(response?.status===200?'':'?error=1'));
}
