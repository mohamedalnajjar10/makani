import 'server-only';
import {cookies,headers} from 'next/headers';

export const apiOptions={baseUrl:process.env.MAKANI_API_URL||'http://127.0.0.1:3002',cache:/** @type {const} */ ('no-store')};
export const staffCookie='makani_staff_access';
export const staffRefresh='makani_staff_refresh';

/** @param {import('@makani/api-client').Login200} tokens @param {string} origin */
export async function writeStaffTokens(tokens, origin) {
  const jar = await cookies();
  const scope = {httpOnly: true, secure: origin.startsWith('https://'), sameSite: /** @type {const} */ ('lax'), path: '/'};
  jar.set(staffCookie, tokens.accessToken, {...scope, maxAge: 900});
  jar.set(staffRefresh, tokens.refreshToken, {...scope, maxAge: 30 * 24 * 60 * 60});
}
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
