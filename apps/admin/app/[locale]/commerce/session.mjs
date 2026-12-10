import 'server-only';
import {cookies,headers} from 'next/headers';

export const apiOptions={baseUrl:process.env.MAKANI_API_URL||'http://127.0.0.1:3002',cache:/** @type {const} */ ('no-store')};
export const staffCookie='makani_staff_access';
export const staffRefresh='makani_staff_refresh';

export async function staffOptions() {
  const token=(await cookies()).get(staffCookie)?.value;
  return {...apiOptions,headers:new Headers(token?{authorization:'Bearer '+token}:{})};
}

export async function staffOrigin() {
  const request=await headers();
  const host=request.get('host');
  const origin=process.env.MAKANI_ADMIN_ORIGIN || (host&&/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)?'http://'+host:'');
  return origin && request.get('origin')===origin?origin:null;
}
