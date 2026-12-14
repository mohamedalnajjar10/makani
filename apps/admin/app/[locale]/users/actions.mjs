'use server';
import {revokeStaffUserSession,updateStaffUser} from '@makani/api-client';
import {staffUserUpdate,viewingId} from '@makani/validation';
import {redirect} from 'next/navigation';
import {staffOrigin,withStaffRetry} from '../commerce/session.mjs';

/** @param {'ar'|'en'} locale @param {string} id @param {FormData} form */
export async function manageUser(locale,id,form) {
  if(locale!=='ar'&&locale!=='en') redirect('/ar/users');
  const path=`/${locale}/users`;
  if(!viewingId.safeParse(id).success||!(await staffOrigin())) redirect(path+'?error=1');
  const session=viewingId.safeParse(form.get('sessionId'));
  if(session.success) {
    const result=await withStaffRetry(options=>revokeStaffUserSession(id,session.data,options).catch(()=>null));
    redirect(path+`?q=${id}&`+(result?.status===200?'done=1':'error=1'));
  }
  const data=staffUserUpdate.safeParse({role:form.get('role'),status:form.get('status'),
    verified:form.has('verified'),trusted:form.has('trusted')});
  if(!data.success) redirect(path+`?q=${id}&error=1`);
  const result=await withStaffRetry(options=>updateStaffUser(id,data.data,options).catch(()=>null));
  redirect(path+`?q=${id}&`+(result?.status===200?'done=1':'error=1'));
}
