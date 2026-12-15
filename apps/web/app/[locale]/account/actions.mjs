'use server';

import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {
  deleteMe, google, login, logout, logoutAll, oauthChallenge, register, requestPhone, revokeSession, updateMe, upgrade, verifyPhone,
} from '@makani/api-client';
import {accountProfileInput, listerUpgradeInput, oauthChallengeInput, oauthInput, parseEgyptPhone} from '@makani/validation';
import {
  apiOptions, clearSessionCookies, forwardedHeaders, protectOrigin, renew, resolveCookieOptions, sanitizeReturnUrl,
  withSessionRetry, writeTokens,
} from './session.mjs';

const MAX_HOURLY_OTP_SENDS = 5;
const PHONE_COOKIES = [
  'makani_phone_challenge',
  'makani_phone_resend',
  'makani_phone_expires',
  'makani_phone_attempts',
];

/** @param {Awaited<ReturnType<typeof cookies>>} jar */
function clearPhoneCookies(jar) {
  for (const name of PHONE_COOKIES) jar.delete(name);
}

/** @param {FormData} form @param {string} field */
const value = (form, field) => String(form.get(field) ?? '');

/** @typedef {{status: 'initial' | 'success' | 'error', reason?: string, code?: string}} AccountActionState */

/** @param {AccountActionState} previous @param {FormData} form @returns {Promise<AccountActionState>} */
export async function accountAction(previous, form) {
  void previous;
  if (!await protectOrigin()) return {status: 'error'};
  const locale = value(form, 'locale') === 'en' ? 'en' : 'ar';
  const action = value(form, 'action');
  const jar = await cookies();
  let redirectTarget = null;

  try {
    switch (action) {
      case 'updateProfile': {
        const input = accountProfileInput.safeParse({fullName: value(form, 'fullName')});
        if (!input.success) return {status: 'error'};
        const result = await withSessionRetry(options => updateMe(input.data, options));
        if (result.status !== 200) return {status: 'error'};
        break;
      }
      case 'deleteAccount': {
        if (value(form, 'confirmDeletion') !== 'on') return {status: 'error'};
        const result = await withSessionRetry(options => deleteMe(options));
        if (result.status !== 204) return {status: 'error'};
        await clearSessionCookies();
        clearPhoneCookies(jar);
        break;
      }
      case 'register': {
        const requestHeaders = await forwardedHeaders({'Idempotency-Key': value(form, 'key') || randomUUID()});
        const result = await register({email: value(form, 'email'), password: value(form, 'password'),
          fullName: value(form, 'fullName')}, {...apiOptions, headers: requestHeaders});
        if (Number(result.status) !== 201) return {status: 'error'};
        break;
      }
      case 'login': {
        const result = await login({email: value(form, 'email'), password: value(form, 'password'), platform: 'WEB'},
          {...apiOptions, headers: await forwardedHeaders()});
        if (result.status !== 200) return {status: 'error'};
        clearPhoneCookies(jar);
        await writeTokens(result.data);
        redirectTarget = sanitizeReturnUrl(value(form, 'returnUrl'), locale);
        break;
      }
      case 'refresh':
        if (!await renew()) return {status: 'error'};
        break;
      case 'logout': {
        const token = jar.get('makani_refresh')?.value;
        try {
          if (token) {
            await logout({refreshToken: token}, {...apiOptions, headers: await forwardedHeaders()}).catch(() => null);
          }
        } finally {
          await clearSessionCookies();
          clearPhoneCookies(jar);
        }
        break;
      }
      case 'logoutAll': {
        const result = await withSessionRetry(options => logoutAll(options));
        if (Number(result.status) !== 204) return {status: 'error'};
        await clearSessionCookies();
        clearPhoneCookies(jar);
        break;
      }
      case 'revokeSession': {
        const sessionId = value(form, 'sessionId');
        if (!sessionId) return {status: 'error'};
        const result = await withSessionRetry(options => revokeSession(sessionId, options));
        if (Number(result.status) !== 204) return {status: 'error'};
        break;
      }
      case 'requestPhone':
      case 'resendPhone': {
        const isResend = action === 'resendPhone';
        const previousAttempts = Math.max(0, Number.parseInt(jar.get('makani_phone_attempts')?.value ?? '0', 10) || 0);
        if (previousAttempts >= MAX_HOURLY_OTP_SENDS) {
          return {status: 'error', reason: 'resendLimitReached'};
        }
        if (isResend) {
          const currentExpires = Date.parse(jar.get('makani_phone_expires')?.value ?? '');
          if (Number.isFinite(currentExpires) && currentExpires > Date.now()) {
            return {status: 'error', code: '429'};
          }
        }
        const rawPhone = isResend ? (jar.get('makani_phone_resend')?.value ?? '') : value(form, 'phone');
        const parsedPhone = parseEgyptPhone(rawPhone);
        if (!parsedPhone.ok) return {status: 'error', reason: 'invalidPhone'};
        const phone = parsedPhone.value;

        const turnstile = value(form, 'cf-turnstile-response');
        const payload = {phone, ...(turnstile && {turnstile})};
        const result = await withSessionRetry(options => requestPhone(payload, options));
        if (result.status !== 202) return {status: 'error', code: String(result.status)};

        const nextAttempts = Math.min(MAX_HOURLY_OTP_SENDS, previousAttempts + 1);
        const phoneCookieOptions = await resolveCookieOptions();
        jar.set('makani_phone_challenge', result.data.challengeId, {...phoneCookieOptions, maxAge: 600});
        jar.set('makani_phone_resend', phone, {...phoneCookieOptions, maxAge: 3600});
        jar.set('makani_phone_expires', result.data.expiresAt, {...phoneCookieOptions, maxAge: 600});
        jar.set('makani_phone_attempts', String(nextAttempts), {...phoneCookieOptions, maxAge: 3600});
        break;
      }
      case 'verifyPhone': {
        const challengeId = jar.get('makani_phone_challenge')?.value;
        if (!challengeId) return {status: 'error', reason: 'invalidOrExpiredCode'};
        const code = value(form, 'code')
          .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
          .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
          .replace(/\D/g, '');
        const result = await withSessionRetry(options => verifyPhone({challengeId, code}, options));
        if (result.status === 409) return {status: 'error', reason: 'phoneAlreadyUsed'};
        if (result.status === 401 || result.status === 404) return {status: 'error', reason: 'invalidOrExpiredCode'};
        if (result.status !== 200) return {status: 'error', code: String(result.status)};
        clearPhoneCookies(jar);
        break;
      }
      case 'upgrade': {
        const input = listerUpgradeInput.safeParse({listerType: value(form, 'listerType')});
        if (!input.success) return {status: 'error'};
        const key = value(form, 'key') || randomUUID();
        const result = await withSessionRetry(options => {
          options.headers.set('Idempotency-Key', key);
          return upgrade(input.data, options);
        });
        if (result.status !== 200 || !await renew()) return {status: 'error'};
        break;
      }
      default:
        return {status: 'error'};
    }
    revalidatePath('/', 'layout');
  } catch {
    return {status: 'error'};
  }
  if (redirectTarget) redirect(redirectTarget);
  return {status: 'success'};
}

export async function requestOAuthChallenge() {
  if (!await protectOrigin()) return {status: 'error', reason: 'origin_mismatch', nonce: null};
  const parsed = oauthChallengeInput.safeParse({provider: 'google'});
  if (!parsed.success) return {status: 'error', reason: 'invalid_input', nonce: null};
  try {
    const result = await oauthChallenge(parsed.data, {...apiOptions, headers: await forwardedHeaders()});
    if (result.status === 503) return {status: 'unavailable', reason: 'unconfigured', nonce: null};
    if (result.status === 429) return {status: 'error', reason: 'rate_limited', nonce: null};
    if (result.status !== 200) return {status: 'error', reason: `api_${result.status}`, nonce: null};
    return {status: 'ready', reason: null, nonce: result.data.nonce};
  } catch {
    return {status: 'error', reason: 'api_unreachable', nonce: null};
  }
}

/** @param {{locale: 'ar' | 'en', idToken: string, nonce: string, returnUrl?: string | null}} payload */
export async function completeOAuthSignIn(payload) {
  if (!await protectOrigin()) return {status: 'error', reason: 'origin_mismatch', redirectTo: null};
  const locale = payload.locale === 'en' ? 'en' : 'ar';
  const input = oauthInput.safeParse({
    idToken: payload.idToken,
    nonce: payload.nonce,
    platform: 'WEB',
  });
  if (!input.success) return {status: 'error', reason: 'invalid_input', redirectTo: null};
  try {
    const result = await google(input.data, {...apiOptions, headers: await forwardedHeaders()});
    if (result.status === 409) return {status: 'conflict', reason: 'email_conflict', redirectTo: null};
    if (result.status === 503) return {status: 'unavailable', reason: 'unconfigured', redirectTo: null};
    if (result.status === 429) return {status: 'error', reason: 'rate_limited', redirectTo: null};
    if (result.status !== 200) return {status: 'error', reason: `api_${result.status}`, redirectTo: null};
    const jar = await cookies();
    clearPhoneCookies(jar);
    await writeTokens(result.data);
    revalidatePath('/', 'layout');
    return {status: 'success', reason: null, redirectTo: sanitizeReturnUrl(payload.returnUrl, locale)};
  } catch {
    return {status: 'error', reason: 'api_unreachable', redirectTo: null};
  }
}
