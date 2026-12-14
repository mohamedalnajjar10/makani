'use server';

import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {
  deleteMe, google, login, logout, logoutAll, oauthChallenge, register, requestPhone, revokeSession, updateMe, upgrade, verifyPhone,
} from '@makani/api-client';
import {accountProfileInput, listerUpgradeInput, oauthChallengeInput, oauthInput} from '@makani/validation';
import {
  apiOptions, authenticatedOptions, cookieOptions, forwardedHeaders, protectOrigin, renew, withSessionRetry, writeTokens,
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

/**
 * Normalizes common Egyptian mobile inputs (010..., 10..., +20 10..., +20 010..., 2010..., Arabic-Indic digits)
 * to strict E.164 `+20(10|11|12|15)XXXXXXXX` while leaving invalid inputs intact for strict API validation.
 * @param {string} raw
 */
function normalizeEgyptPhone(raw) {
  const ascii = raw
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '');
  if (/^\+20(?:10|11|12|15)\d{8}$/.test(ascii)) return ascii;
  if (/^\+200(?:10|11|12|15)\d{8}$/.test(ascii)) return `+20${ascii.slice(4)}`;
  if (/^0020(?:10|11|12|15)\d{8}$/.test(ascii)) return `+${ascii.slice(2)}`;
  if (/^00200(?:10|11|12|15)\d{8}$/.test(ascii)) return `+20${ascii.slice(5)}`;
  if (/^20(?:10|11|12|15)\d{8}$/.test(ascii)) return `+${ascii}`;
  if (/^200(?:10|11|12|15)\d{8}$/.test(ascii)) return `+20${ascii.slice(3)}`;
  if (/^0(?:10|11|12|15)\d{8}$/.test(ascii)) return `+20${ascii.slice(1)}`;
  if (/^(?:10|11|12|15)\d{8}$/.test(ascii)) return `+20${ascii}`;
  return ascii;
}

/** @typedef {{status: 'initial' | 'success' | 'error', reason?: string, code?: string}} AccountActionState */

/** @param {AccountActionState} previous @param {FormData} form @returns {Promise<AccountActionState>} */
export async function accountAction(previous, form) {
  void previous;
  if (!await protectOrigin()) return {status: 'error'};
  const locale = value(form, 'locale') === 'en' ? 'en' : 'ar';
  const action = value(form, 'action');
  const jar = await cookies();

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
        jar.delete('makani_access');
        jar.delete('makani_refresh');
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
          for (const name of ['makani_access', 'makani_refresh']) jar.delete(name);
          clearPhoneCookies(jar);
        }
        break;
      }
      case 'logoutAll': {
        const result = await withSessionRetry(options => logoutAll(options));
        if (Number(result.status) !== 204) return {status: 'error'};
        for (const name of ['makani_access', 'makani_refresh']) jar.delete(name);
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
        const phone = normalizeEgyptPhone(rawPhone);
        if (!/^\+20(?:10|11|12|15)\d{8}$/.test(phone)) return {status: 'error', reason: 'invalidPhone'};

        const turnstile = value(form, 'cf-turnstile-response');
        const payload = {phone, ...(turnstile && {turnstile})};
        let result = await requestPhone(payload, await authenticatedOptions());
        if (result.status === 401 && await renew()) {
          result = await requestPhone(payload, await authenticatedOptions());
        }
        if (result.status !== 202) return {status: 'error', code: String(result.status)};

        const nextAttempts = Math.min(MAX_HOURLY_OTP_SENDS, previousAttempts + 1);
        jar.set('makani_phone_challenge', result.data.challengeId, {...cookieOptions, maxAge: 600});
        jar.set('makani_phone_resend', phone, {...cookieOptions, maxAge: 3600});
        jar.set('makani_phone_expires', result.data.expiresAt, {...cookieOptions, maxAge: 600});
        jar.set('makani_phone_attempts', String(nextAttempts), {...cookieOptions, maxAge: 3600});
        break;
      }
      case 'verifyPhone': {
        const challengeId = jar.get('makani_phone_challenge')?.value;
        if (!challengeId) return {status: 'error', reason: 'invalidOrExpiredCode'};
        const code = value(form, 'code')
          .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
          .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
          .replace(/\D/g, '');
        let result = await verifyPhone({challengeId, code}, await authenticatedOptions());
        if (result.status === 401 && await renew()) {
          result = await verifyPhone({challengeId, code}, await authenticatedOptions());
        }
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
    revalidatePath(`/${locale}/account`);
    return {status: 'success'};
  } catch {
    return {status: 'error'};
  }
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

/** @param {{locale: 'ar' | 'en', idToken: string, nonce: string}} payload */
export async function completeOAuthSignIn(payload) {
  if (!await protectOrigin()) return {status: 'error', reason: 'origin_mismatch'};
  const locale = payload.locale === 'en' ? 'en' : 'ar';
  const input = oauthInput.safeParse({
    idToken: payload.idToken,
    nonce: payload.nonce,
    platform: 'WEB',
  });
  if (!input.success) return {status: 'error', reason: 'invalid_input'};
  try {
    const result = await google(input.data, {...apiOptions, headers: await forwardedHeaders()});
    if (result.status === 409) return {status: 'conflict', reason: 'email_conflict'};
    if (result.status === 503) return {status: 'unavailable', reason: 'unconfigured'};
    if (result.status === 429) return {status: 'error', reason: 'rate_limited'};
    if (result.status !== 200) return {status: 'error', reason: `api_${result.status}`};
    const jar = await cookies();
    clearPhoneCookies(jar);
    await writeTokens(result.data);
    revalidatePath(`/${locale}/account`);
    return {status: 'success', reason: null};
  } catch {
    return {status: 'error', reason: 'api_unreachable'};
  }
}
