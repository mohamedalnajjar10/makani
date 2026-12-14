'use server';
import {randomUUID} from 'node:crypto';
import {retireStaffPlan,saveStaffPlan,updateStaffPlanAssignment} from '@makani/api-client';
import {assignmentChange,planCode,planEditor,viewingId} from '@makani/validation';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../session.mjs';

/** @param {'ar'|'en'} locale @param {string|null} code @param {FormData} form */
export async function saveCatalog(locale,code,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/commerce/catalog`;
  const data=planEditor.safeParse({nameAr:form.get('nameAr'),nameEn:form.get('nameEn'),
    displayPriceEgp:form.get('displayPriceEgp')||null,durationDays:Number(form.get('durationDays')),listingSlots:Number(form.get('listingSlots')),
    featureDays:Number(form.get('featureDays')),refreshCredits:Number(form.get('refreshCredits')),
    includesVerifiedBadge:form.has('verified'),active:form.has('active')});
  const identifier=planCode.safeParse(code??form.get('code'));
  if(!data.success||!identifier.success||!(await staffOrigin())) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>saveStaffPlan(identifier.data,data.data,options).catch(()=>null));
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} code */
export async function retireCatalog(locale,code) {
  const path=locale==='en'?'/en/commerce/catalog':'/ar/commerce/catalog';
  if(!planCode.safeParse(code).success||!(await staffOrigin())) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>retireStaffPlan(code,options).catch(()=>null));
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {string} userId @param {string} id @param {FormData} form */
export async function manageAssignment(locale,userId,id,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  if(!viewingId.safeParse(userId).success||!viewingId.safeParse(id).success) redirect(`/${locale}/commerce/catalog?error=1`);
  const path=`/${locale}/commerce/catalog?user=${userId}`;
  const action=form.get('action'),reason=form.get('reason');
  const data=assignmentChange.safeParse(action==='EXTEND'?{action,reason,days:Number(form.get('amount'))}:
    action==='ADJUST'?{action,reason,credit:form.get('credit'),delta:Number(form.get('amount'))}:{action,reason});
  if(!data.success||!(await staffOrigin())) redirect(path+'&error=1');
  const operationKey=String(form.get('operation')||randomUUID());
  const result=await withStaffRetry(options=>{
    options.headers.set('idempotency-key',operationKey);
    return updateStaffPlanAssignment(userId,id,data.data,options).catch(()=>null);
  });
  redirect(path+(result?.status===200?'&done=1':'&error=1'));
}
