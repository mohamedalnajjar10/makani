'use client';

import {useState} from 'react';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {completeOAuthSignIn, requestOAuthChallenge} from './actions.mjs';

/**
 * @param {{locale: 'ar' | 'en', googleClientId?: string, appleClientId?: string, appleRedirectUri?: string}} props
 */
export function OAuthButtons({locale, googleClientId, appleClientId, appleRedirectUri}) {
  const [status, setStatus] = useState(/** @type {'idle' | 'pending' | 'unconfigured' | 'error'} */ ('idle'));
  const copy = messages[locale].identity;

  async function signInWithGoogle() {
    if (!googleClientId) {
      setStatus('unconfigured');
      return;
    }
    setStatus('pending');
    const challenge = await requestOAuthChallenge('google');
    if (challenge.status !== 'ready' || !challenge.nonce) {
      setStatus('error');
      return;
    }
    const gsi = /** @type {{google?: {accounts?: {id?: {initialize: Function, prompt: Function}}}}} */ (window).google?.accounts?.id;
    if (!gsi) {
      setStatus('error');
      return;
    }
    const nonce = challenge.nonce;
    gsi.initialize({
      client_id: googleClientId,
      nonce,
      /** @param {{credential?: string}} response */
      callback: async response => {
        if (!response?.credential) {
          setStatus('error');
          return;
        }
        const done = await completeOAuthSignIn({locale, provider: 'google', idToken: response.credential, nonce});
        setStatus(done.status === 'success' ? 'idle' : 'error');
      },
    });
    gsi.prompt();
  }

  async function signInWithApple() {
    if (!appleClientId) {
      setStatus('unconfigured');
      return;
    }
    setStatus('pending');
    const challenge = await requestOAuthChallenge('apple');
    if (challenge.status !== 'ready' || !challenge.nonce) {
      setStatus('error');
      return;
    }
    const appleSdk = /** @type {{AppleID?: {auth?: {init: Function, signIn: Function}}}} */ (window).AppleID?.auth;
    if (!appleSdk) {
      setStatus('error');
      return;
    }
    try {
      appleSdk.init({
        clientId: appleClientId,
        scope: 'name email',
        redirectURI: appleRedirectUri || window.location.href,
        nonce: challenge.nonce,
        usePopup: true,
      });
      const response = await appleSdk.signIn();
      const idToken = response?.authorization?.id_token;
      const first = response?.user?.name?.firstName ?? '';
      const last = response?.user?.name?.lastName ?? '';
      const fullName = `${first} ${last}`.trim() || undefined;
      if (typeof idToken !== 'string') {
        setStatus('error');
        return;
      }
      const done = await completeOAuthSignIn({locale, provider: 'apple', idToken, nonce: challenge.nonce, fullName});
      setStatus(done.status === 'success' ? 'idle' : 'error');
    } catch {
      setStatus('error');
    }
  }

  return <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5">
    {googleClientId && <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />}
    {appleClientId && <Script src="https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js" strategy="afterInteractive" />}
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={status === 'pending'} onClick={() => void signInWithGoogle()}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-900 disabled:opacity-60">
        {copy.continueWithGoogle}
      </button>
      <button type="button" disabled={status === 'pending'} onClick={() => void signInWithApple()}
        className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-60">
        {copy.continueWithApple}
      </button>
    </div>
    {status === 'unconfigured' && <p role="status" className="text-slate-700">{copy.oauthPending}</p>}
    {status === 'error' && <p role="alert" className="text-red-800">{copy.error}</p>}
  </section>;
}
