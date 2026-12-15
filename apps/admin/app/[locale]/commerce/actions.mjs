'use server';

import {cairoDateTimeToIso} from '@makani/ui/lib/cairo-time';

import {activatePlanAssignment,declineStaffPlanRequest,disableAdminSponsor,enrollAdminSecondFactor,getMe,login,logout,patchCompoundLead,resolvePropertyReport,saveAdminSponsor,verifyAdminSecondFactor} from '@makani/api-client';
import {adminChallenge,assignmentInput,compoundLeadChange,idempotencyKey,planRequestDecline,reportDecision,sponsorInput,viewingId} from '@makani/validation';
import {revalidatePath} from 'next/cache';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {staffCookie,staffPublicOptions,staffRefresh,staffOrigin,withStaffRetry,writeStaffTokens} from './session.mjs';

/** @param {string} locale @param {FormData} form */
export async function signInStaff(locale,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const origin=await staffOrigin();
  if (!origin) redirect(`/${locale}/commerce?error=origin`);
  const email=String(form.get('email')??'').trim();
  const password=String(form.get('password')??'');
  if (!email || !password) redirect(`/${locale}/commerce?error=invalid_credentials`);
  const publicOptions=await staffPublicOptions();
  const result=await login({email,password,platform:'WEB'},publicOptions).catch(()=>null);
  if (!result || result.status>=500) redirect(`/${locale}/commerce?error=unavailable`);
  if (result.status===429) redirect(`/${locale}/commerce?error=rate_limited`);
  if (result.status!==200) redirect(`/${locale}/commerce?error=invalid_credentials`);
  const profileHeaders=new Headers(publicOptions.headers);
  profileHeaders.set('authorization','Bearer '+result.data.accessToken);
  const profile=await getMe({...publicOptions,headers:profileHeaders}).catch(()=>null);
  if (!profile || profile.status>=500) {
    await logout({refreshToken:result.data.refreshToken},publicOptions).catch(()=>null);
    redirect(`/${locale}/commerce?error=unavailable`);
  }
  if (profile.status!==200 || !['ADMIN','MODERATOR'].includes(profile.data.role)) {
    await logout({refreshToken:result.data.refreshToken},publicOptions).catch(()=>null);
    redirect(`/${locale}/commerce?error=forbidden`);
  }
  await writeStaffTokens(result.data, origin);
  revalidatePath('/', 'layout');
  redirect(`/${locale}/commerce`);
}

/** @param {string} locale */
export async function signOutStaff(locale) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce');
  if (!(await staffOrigin())) redirect(`/${locale}/commerce?error=origin`);
  const jar=await cookies();
  const refresh=jar.get(staffRefresh)?.value;
  if (refresh) await logout({refreshToken:refresh},await staffPublicOptions()).catch(()=>null);
  jar.delete({name:staffCookie,path:'/'});
  jar.delete({name:staffRefresh,path:'/'});
  revalidatePath('/', 'layout');
  redirect(`/${locale}/commerce`);
}

/** @param {'ar'|'en'} locale @param {string} userId @param {string} requestId @param {string} key @param {FormData} form */
export async function activateRequest(locale,userId,requestId,key,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const path=`/${locale}/commerce/plans`;
  const input=assignmentInput.safeParse({requestId,externalRef:form.get('externalRef')||undefined,recordedRevenueEgp:form.get('revenue')||undefined});
  if (!input.success || !viewingId.safeParse(userId).success || !idempotencyKey.safeParse(key).success || !(await staffOrigin())) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>{
    options.headers.set('idempotency-key',key);
    return activatePlanAssignment(userId,input.data,options).catch(()=>null);
  });
  if (result?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(result?.status===201?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function declineRequest(locale,id,form) {
  const path=locale==='en'?'/en/commerce/plans':'/ar/commerce/plans';
  const input=planRequestDecline.safeParse({reason:form.get('reason')});
  if(!input.success||!viewingId.safeParse(id).success||!(await staffOrigin())) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>declineStaffPlanRequest(id,input.data,options).catch(()=>null));
  redirect(path+(result?.status===200?'?declined=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function updateConsultation(locale,id,form) {
  if (locale!=='ar' && locale!=='en') redirect('/ar/commerce?error=1');
  const path=`/${locale}/commerce/compound-leads`;
  const input=compoundLeadChange.safeParse({status:form.get('status'),assignee:form.get('assignee')||null,note:form.get('note')||null});
  if (!input.success || !viewingId.safeParse(id).success || !(await staffOrigin())) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>patchCompoundLead(id,input.data,options).catch(()=>null));
  if (result?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}

/** @typedef {{secret?:string,error?:boolean}} FactorState */

/** @returns {Promise<FactorState>} */
export async function enrollStaffFactor() {
  if (!(await staffOrigin())) return {error:true};
  const result=await withStaffRetry(options=>enrollAdminSecondFactor(options).catch(()=>null));
  return result?.status===201?{secret:result.data.secret}:{error:true};
}

/** @param {'ar'|'en'} locale @param {FactorState} _state @param {FormData} form @returns {Promise<FactorState>} */
export async function verifyStaffFactor(locale,_state,form) {
  void _state;
  if ((locale!=='ar' && locale!=='en') || !(await staffOrigin())) return {error:true};
  const input=adminChallenge.safeParse({code:form.get('code')});
  if (!input.success) return {error:true};
  const result=await withStaffRetry(options=>verifyAdminSecondFactor(input.data,options).catch(()=>null));
  if (result?.status!==201) return {error:true};
  redirect(`/${locale}/commerce`);
}

/** @param {'ar'|'en'} locale @param {string} reportId @param {FormData} form */
export async function handleReport(locale,reportId,form) {
  if (locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/reports`;
  const decision=reportDecision.safeParse({action:form.get('action'),note:form.get('note')});
  if (!decision.success||!viewingId.safeParse(reportId).success||!(await staffOrigin())) redirect(path+'?error=1');
  const response=await withStaffRetry(options=>resolvePropertyReport(reportId,decision.data,options).catch(()=>null));
  if (response?.status===401) redirect(`/${locale}/commerce`);
  redirect(path+(response?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function editSponsor(locale,id,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/sponsored-slots`;
  if(!viewingId.safeParse(id).success||!(await staffOrigin())) redirect(path+'?error=1');
  if(form.get('action')==='disable') {
    const result=await withStaffRetry(options=>disableAdminSponsor(id,options).catch(()=>null));
    redirect(path+(result?.status===200?'?done=1':'?error=1'));
  }
  const payload=sponsorInput.safeParse({type:form.get('type'),nameAr:form.get('nameAr'),nameEn:form.get('nameEn'),
    gov:form.get('gov')||null,city:form.get('city')||null,district:form.get('district')||null,category:form.get('category')||null,
    imageUrl:form.get('image'),targetUrl:form.get('target'),priority:Number(form.get('priority')),active:form.has('active'),
    startsAt:cairoDateTimeToIso(form.get('startsAt')),endsAt:cairoDateTimeToIso(form.get('endsAt')),
  });
  if(!payload.success) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>saveAdminSponsor(id,payload.data,options).catch(()=>null));
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}
