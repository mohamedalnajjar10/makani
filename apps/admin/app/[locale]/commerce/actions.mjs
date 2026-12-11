'use server';

import {activatePlanAssignment,declineStaffPlanRequest,disableAdminSponsor,enrollAdminSecondFactor,getMe,login,logout,patchCompoundLead,resolvePropertyReport,saveAdminSponsor,verifyAdminSecondFactor} from '@makani/api-client';
import {adminChallenge,assignmentInput,compoundLeadChange,idempotencyKey,planRequestDecline,reportDecision,sponsorInput,viewingId} from '@makani/validation';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {apiOptions,staffCookie,staffRefresh,staffOptions,staffOrigin} from './session.mjs';

/** @param {string} locale @param {FormData} form */
export async function signInStaff(locale,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const origin=await staffOrigin();
  if (!origin) redirect(`/${locale}/commerce?error=1`);
  const result=await login({email:String(form.get('email')??''),password:String(form.get('password')??''),platform:'WEB'},apiOptions).catch(()=>null);
  if (result?.status!==200) redirect(`/${locale}/commerce?error=1`);
  const profile=await getMe({...apiOptions,headers:{authorization:'Bearer '+result.data.accessToken}}).catch(()=>null);
  if (profile?.status!==200 || !['ADMIN','MODERATOR'].includes(profile.data.role)) {
    await logout({refreshToken:result.data.refreshToken},apiOptions).catch(()=>null);
    redirect(`/${locale}/commerce?error=1`);
  }
  const jar=await cookies();
  const scope={httpOnly:true,secure:origin.startsWith('https://'),sameSite:/** @type {const} */ ('lax'),path:'/',maxAge:900};
  jar.set(staffCookie,result.data.accessToken,scope);
  jar.set(staffRefresh,result.data.refreshToken,scope);
  redirect(`/${locale}/commerce`);
}

/** @param {string} locale */
export async function signOutStaff(locale) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce');
  if (!(await staffOrigin())) redirect(`/${locale}/commerce?error=1`);
  const jar=await cookies();
  const refresh=jar.get(staffRefresh)?.value;
  if (refresh) await logout({refreshToken:refresh},apiOptions).catch(()=>null);
  jar.delete(staffCookie);
  jar.delete(staffRefresh);
  redirect(`/${locale}/commerce`);
}

/** @param {'ar'|'en'} locale @param {string} userId @param {string} requestId @param {string} key @param {FormData} form */
export async function activateRequest(locale,userId,requestId,key,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const path=`/${locale}/commerce/plans`;
  const input=assignmentInput.safeParse({requestId,externalRef:form.get('externalRef')||undefined,recordedRevenueEgp:form.get('revenue')||undefined});
  if (!input.success || !viewingId.safeParse(userId).success || !idempotencyKey.safeParse(key).success || !(await staffOrigin())) redirect(path+'?error=1');
  const options=await staffOptions();
  options.headers.set('idempotency-key',key);
  const result=await activatePlanAssignment(userId,input.data,options).catch(()=>null);
  if (result?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(result?.status===201?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function declineRequest(locale,id,form) {
  const path=locale==='en'?'/en/commerce/plans':'/ar/commerce/plans';
  const input=planRequestDecline.safeParse({reason:form.get('reason')});
  if(!input.success||!viewingId.safeParse(id).success||!(await staffOrigin())) redirect(path+'?error=1');
  const result=await declineStaffPlanRequest(id,input.data,await staffOptions()).catch(()=>null);
  redirect(path+(result?.status===200?'?declined=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function updateConsultation(locale,id,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const path=`/${locale}/commerce/compound-leads`;
  const input=compoundLeadChange.safeParse({status:form.get('status'),assignee:form.get('assignee')||null,note:form.get('note')||null});
  if (!input.success || !viewingId.safeParse(id).success || !(await staffOrigin())) redirect(path+'?error=1');
  const result=await patchCompoundLead(id,input.data,await staffOptions()).catch(()=>null);
  if (result?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}

/** @typedef {{secret?:string,error?:boolean}} FactorState */

/** @returns {Promise<FactorState>} */
export async function enrollStaffFactor() {
  if (!(await staffOrigin())) return {error:true};
  const result=await enrollAdminSecondFactor(await staffOptions()).catch(()=>null);
  return result?.status===201?{secret:result.data.secret}:{error:true};
}

/** @param {'ar'|'en'} locale @param {FactorState} _state @param {FormData} form @returns {Promise<FactorState>} */
export async function verifyStaffFactor(locale,_state,form) {
  void _state;
  if ((locale!=='ar' && locale!=='en') || !(await staffOrigin())) return {error:true};
  const input=adminChallenge.safeParse({code:form.get('code')});
  if (!input.success) return {error:true};
  const result=await verifyAdminSecondFactor(input.data,await staffOptions()).catch(()=>null);
  if (result?.status!==201) return {error:true};
  redirect(`/${locale}/commerce`);
}

/** @param {'ar'|'en'} locale @param {string} reportId @param {FormData} form */
export async function handleReport(locale,reportId,form) {
  if (locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/reports`;
  const decision=reportDecision.safeParse({action:form.get('action'),note:form.get('note')});
  if (!decision.success||!viewingId.safeParse(reportId).success||!(await staffOrigin())) redirect(path+'?error=1');
  const response=await resolvePropertyReport(reportId,decision.data,await staffOptions()).catch(()=>null);
  if (response?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(response?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function editSponsor(locale,id,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/sponsored-slots`;
  if(!viewingId.safeParse(id).success||!(await staffOrigin())) redirect(path+'?error=1');
  const options=await staffOptions();
  if(form.get('action')==='disable') {
    const result=await disableAdminSponsor(id,options).catch(()=>null);
    redirect(path+(result?.status===200?'?done=1':'?error=1'));
  }
  const payload=sponsorInput.safeParse({type:form.get('type'),nameAr:form.get('nameAr'),nameEn:form.get('nameEn'),
    gov:form.get('gov')||null,city:form.get('city')||null,district:form.get('district')||null,category:form.get('category')||null,
    imageUrl:form.get('image'),targetUrl:form.get('target'),priority:Number(form.get('priority')),active:form.has('active'),
    startsAt:String(form.get('startsAt'))+':00Z',endsAt:String(form.get('endsAt'))+':00Z',
  });
  if(!payload.success) redirect(path+'?error=1');
  const result=await saveAdminSponsor(id,payload.data,options).catch(()=>null);
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}
