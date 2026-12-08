'use client';

import {useRef, useState} from 'react';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {completeOAuthSignIn, requestOAuthChallenge} from './actions.mjs';

/**
 * @param {{locale: 'ar' | 'en', googleClientId?: string}} props
 */
export function OAuthButtons({locale, googleClientId}) {
  const [status, setStatus] = useState(/** @type {'idle' | 'pending' | 'unconfigured' | 'error'} */ ('idle'));
  const googleButtonRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const copy = messages[locale].identity;

  async function signInWithGoogle() {
    if (!googleClientId) {
      setStatus('unconfigured');
      return;
    }
    setStatus('pending');
    const challenge = await requestOAuthChallenge();
    if (challenge.status !== 'ready' || !challenge.nonce) {
      setStatus('error');
      return;
    }
    const gsi = /** @type {{google?: {accounts?: {id?: {initialize: Function, prompt: Function, renderButton?: Function}}}}} */ (window).google?.accounts?.id;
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
        setStatus('pending');
        const done = await completeOAuthSignIn({locale, idToken: response.credential, nonce});
        setStatus(done.status === 'success' ? 'idle' : 'error');
      },
    });
    if (typeof gsi.renderButton === 'function' && googleButtonRef.current) {
      googleButtonRef.current.innerHTML = '';
      gsi.renderButton(googleButtonRef.current, {theme: 'outline', size: 'large', text: 'continue_with', locale});
    }
    setStatus('idle');
    gsi.prompt();
  }

  return <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5">
    {googleClientId && <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />}
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={status === 'pending'} onClick={() => void signInWithGoogle()}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-900 disabled:opacity-60">
        {copy.continueWithGoogle}
      </button>
    </div>
    <div ref={googleButtonRef} />
    {status === 'unconfigured' && <p role="status" className="text-slate-700">{copy.oauthPending}</p>}
    {status === 'error' && <p role="alert" className="text-red-800">{copy.error}</p>}
  </section>;
}
