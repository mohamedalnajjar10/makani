'use server';
import {applyStaffSynonyms,deleteStaffSynonym,saveStaffSynonym,saveStaffTaxonomy} from '@makani/api-client';
import {synonymTerm,synonymValues,taxonomyEntry,taxonomyId,taxonomyUpdate} from '@makani/validation';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale @param {'taxonomy'|'synonyms'} screen */
async function guard(locale,screen) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/commerce');
  const path=`/${locale}/settings/${screen}`;
  if(!(await staffOrigin())) redirect(path+'?error=1');
  return path;
}

/** @param {'ar'|'en'} locale @param {'category'|'amenity'} kind @param {number} id @param {FormData} form */
export async function editTaxonomy(locale,kind,id,form) {
  const path=await guard(locale,'taxonomy');
  const data=taxonomyUpdate.safeParse({active:form.has('active'),order:Number(form.get('order')),
    ...(kind==='category'?{purposes:form.getAll('purpose')}:{})});
  if(!data.success||!taxonomyEntry.shape.kind.safeParse(kind).success||!taxonomyId.safeParse(id).success) redirect(path+'?error=1');
  const response=await withStaffRetry(options=>saveStaffTaxonomy(kind,String(id),data.data,options).catch(()=>null));
  redirect(path+(response?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale @param {FormData} form */
export async function editSynonym(locale,form) {
  const path=await guard(locale,'synonyms');
  const term=synonymTerm.safeParse(form.get('term'));
  if(!term.success) redirect(path+'?error=1');
  if(form.get('action')==='delete') {
    const result=await withStaffRetry(options=>deleteStaffSynonym(term.data,options).catch(()=>null));
    redirect(path+(result?.status===200?'?done=1':'?error=1'));
  }
  const data=synonymValues.safeParse({values:String(form.get('values')??'').split(/\r?\n/).filter(value=>value.trim())});
  if(!data.success) redirect(path+'?error=1');
  const result=await withStaffRetry(options=>saveStaffSynonym(term.data,data.data,options).catch(()=>null));
  redirect(path+(result?.status===200?'?done=1':'?error=1'));
}

/** @param {'ar'|'en'} locale */
export async function applySynonyms(locale) {
  const path=await guard(locale,'synonyms');
  const result=await withStaffRetry(options=>applyStaffSynonyms(options).catch(()=>null));
  redirect(path+(result?.status===201?'?done=1':'?error=1'));
}
