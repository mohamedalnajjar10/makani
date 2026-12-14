'use server';
import {decidePropertyReview,lockPropertyReview,revokePropertyPhoto} from '@makani/api-client';
import {photoRevocation,reviewDecision,viewingId} from '@makani/validation';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale @param {string} id @param {string} revisionId @param {number} version @param {FormData} form */
export async function updateReview(locale,id,revisionId,version,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/moderation/${id}`;
  if(!viewingId.safeParse(id).success||!viewingId.safeParse(revisionId).success||!(await staffOrigin())) redirect(`/${locale}/moderation`);
  const action=form.get('action');
  if(action==='lock') {
    const result=await withStaffRetry(options=>lockPropertyReview(id,revisionId,{version},options).catch(()=>null));
    redirect(path+(result?.status===201?'?leased=1':'?error=1'));
  }
  if(action==='revoke') {
    const input=photoRevocation.safeParse({version,mediaId:form.get('mediaId'),reason:form.get('reason')});
    if(!input.success) redirect(path+'?error=1');
    const result=await withStaffRetry(options=>revokePropertyPhoto(id,input.data,options).catch(()=>null));
    redirect(path+(result?.status===201?'':'?error=1'));
  }
  const input=reviewDecision.safeParse({version,revisionId,decision:action,reason:String(form.get('reason')??'').trim()||form.get('preset')||undefined});
  if(!input.success) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>decidePropertyReview(id,input.data,options).catch(()=>null));
  redirect(result?.status===201?`/${locale}/moderation`:path+'?error=1');
}
