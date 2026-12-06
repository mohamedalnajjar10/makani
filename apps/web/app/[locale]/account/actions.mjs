'use server';

import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {apple, google, login, logout, oauthChallenge, register, requestPhone, upgrade, verifyPhone} from '@makani/api-client';
import {listerUpgradeInput, oauthChallengeInput, oauthInput} from '@makani/validation';
import {
  apiOptions, authenticatedOptions, cookieOptions, forwardedHeaders, protectOrigin, renew, writeTokens,
} from './session.mjs';

/** @param {FormData} form @param {string} field */
const value = (form, field) => String(form.get(field) ?? '');

/** @param {unknown} previous @param {FormData} form */
export async function accountAction(previous, form) {
  void previous;
  if (!await protectOrigin()) return {status: 'error'};
  const locale = value(form, 'locale') === 'en' ? 'en' : 'ar';
  const action = value(form, 'action');
  const jar = await cookies();

  try {
    switch (action) {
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
        jar.delete('makani_phone_challenge');
        await writeTokens(result.data);
        break;
      }
      case 'refresh':
        if (!await renew()) return {status: 'error'};
        break;
      case 'logout': {
        const token = jar.get('makani_refresh')?.value;
        if (token) {
          const result = await logout({refreshToken: token}, apiOptions);
          if (Number(result.status) !== 204) return {status: 'error'};
        }
        for (const name of ['makani_access', 'makani_refresh', 'makani_phone_challenge']) jar.delete(name);
        break;
      }
      case 'requestPhone': {
        const turnstile = value(form, 'cf-turnstile-response');
        const result = await requestPhone({phone: value(form, 'phone'), ...(turnstile && {turnstile})}, await authenticatedOptions());
        if (result.status !== 202) return {status: 'error'};
        jar.set('makani_phone_challenge', result.data.challengeId, {...cookieOptions, maxAge: 300});
        break;
      }
      case 'verifyPhone': {
        const challengeId = jar.get('makani_phone_challenge')?.value;
        if (!challengeId) return {status: 'error'};
        const result = await verifyPhone({challengeId, code: value(form, 'code')}, await authenticatedOptions());
        if (result.status !== 200) return {status: 'error'};
        jar.delete('makani_phone_challenge');
        break;
      }
      case 'upgrade': {
        const input = listerUpgradeInput.safeParse({listerType: value(form, 'listerType')});
        if (!input.success) return {status: 'error'};
        const options = await authenticatedOptions();
        options.headers.set('Idempotency-Key', value(form, 'key') || randomUUID());
        const result = await upgrade(input.data, options);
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

/** @param {'google' | 'apple'} provider */
export async function requestOAuthChallenge(provider) {
  if (!await protectOrigin()) return {status: 'error', nonce: null};
  const parsed = oauthChallengeInput.safeParse({provider});
  if (!parsed.success) return {status: 'error', nonce: null};
  try {
    const result = await oauthChallenge(parsed.data, {...apiOptions, headers: await forwardedHeaders()});
    if (result.status !== 200) return {status: 'error', nonce: null};
    return {status: 'ready', nonce: result.data.nonce};
  } catch {
    return {status: 'error', nonce: null};
  }
}

/** @param {{locale: 'ar' | 'en', provider: 'google' | 'apple', idToken: string, nonce: string, fullName?: string}} payload */
export async function completeOAuthSignIn(payload) {
  if (!await protectOrigin()) return {status: 'error'};
  const locale = payload.locale === 'en' ? 'en' : 'ar';
  const providerCheck = oauthChallengeInput.safeParse({provider: payload.provider});
  const input = oauthInput.safeParse({
    idToken: payload.idToken,
    nonce: payload.nonce,
    platform: 'WEB',
    ...(payload.fullName ? {fullName: payload.fullName} : {}),
  });
  if (!providerCheck.success || !input.success) return {status: 'error'};
  try {
    const exchange = providerCheck.data.provider === 'google' ? google : apple;
    const result = await exchange(input.data, {...apiOptions, headers: await forwardedHeaders()});
    if (result.status !== 200) return {status: 'error'};
    const jar = await cookies();
    jar.delete('makani_phone_challenge');
    await writeTokens(result.data);
    revalidatePath(`/${locale}/account`);
    return {status: 'success'};
  } catch {
    return {status: 'error'};
  }
}
