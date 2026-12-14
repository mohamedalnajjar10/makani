'use client';

import {useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {Button} from '@makani/ui/components/button';
import {completeOAuthSignIn, requestOAuthChallenge} from './actions.mjs';

/**
 * Waits briefly for the Google Identity Services SDK to finish initializing on slow connections.
 * Returns immediately (0ms) when `window.google.accounts.id` is already available.
 * @param {number} [timeoutMs]
 */
async function waitForGoogleGsi(timeoutMs = 5000) {
  const read = () =>
    /** @type {{google?: {accounts?: {id?: {initialize: Function, prompt: Function, renderButton?: Function}}}}} */ (window)
      .google?.accounts?.id;
  const existing = read();
  if (existing) return existing;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
    const ready = read();
    if (ready) return ready;
  }
  return null;
}

/**
 * @param {{locale: 'ar' | 'en', googleClientId?: string}} props
 */
export function OAuthButtons({locale, googleClientId}) {
  const router = useRouter();
  const [status, setStatus] = useState(
    /** @type {'idle' | 'pending' | 'ready' | 'unconfigured' | 'conflict' | 'error'} */ ('idle'),
  );
  const [errorReason, setErrorReason] = useState(/** @type {string | null} */ (null));
  const [gsiLoadFailed, setGsiLoadFailed] = useState(false);
  const googleButtonRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const copy = messages[locale].identity;
  const authUi = messages[locale].authUi;

  function resolveErrorText() {
    if (errorReason === 'gsi_blocked') {
      return locale === 'ar'
        ? 'تعذّر تحميل خدمة Google Sign-In في المتصفح (تحقق من الاتصال أو تعطيل حظر الإعلانات/Brave Shields لهذا الموقع).'
        : 'Could not load Google Sign-In in the browser (check your network or disable ad-blockers / Brave Shields for this site).';
    }
    if (errorReason === 'api_unreachable') {
      return locale === 'ar'
        ? 'تعذّر الاتصال بخادم المصادقة. تأكد من تشغيل خادم الـ API وحاول مجددًا.'
        : 'Could not reach the authentication API server. Please ensure the API is running and try again.';
    }
    if (errorReason === 'rate_limited') {
      return messages[locale].apiProblems['429'];
    }
    return copy.error;
  }

  async function signInWithGoogle() {
    if (!googleClientId) {
      setStatus('unconfigured');
      return;
    }
    setStatus('pending');
    setErrorReason(null);
    const [challenge, gsi] = await Promise.all([
      requestOAuthChallenge(),
      gsiLoadFailed ? Promise.resolve(null) : waitForGoogleGsi(),
    ]);
    if (challenge.status === 'unavailable') {
      setStatus('unconfigured');
      return;
    }
    if (challenge.status !== 'ready' || !challenge.nonce) {
      setErrorReason(challenge.reason || 'error');
      setStatus('error');
      return;
    }
    if (!gsi) {
      setErrorReason('gsi_blocked');
      setStatus('error');
      return;
    }
    const nonce = challenge.nonce;
    gsi.initialize({
      client_id: googleClientId,
      nonce,
      auto_select: false,
      use_fedcm_for_prompt: false,
      /** @param {{credential?: string}} response */
      callback: async response => {
        if (!response?.credential) {
          setErrorReason('error');
          setStatus('error');
          return;
        }
        setStatus('pending');
        setErrorReason(null);
        const done = await completeOAuthSignIn({locale, idToken: response.credential, nonce});
        if (done.status === 'success') {
          setStatus('idle');
          router.refresh();
          return;
        }
        setErrorReason(done.reason || 'error');
        setStatus(done.status === 'conflict' ? 'conflict' : done.status === 'unavailable' ? 'unconfigured' : 'error');
      },
    });
    if (typeof gsi.renderButton === 'function' && googleButtonRef.current) {
      googleButtonRef.current.innerHTML = '';
      gsi.renderButton(googleButtonRef.current, {theme: 'outline', size: 'large', text: 'continue_with', locale});
      setStatus('ready');
    } else {
      setStatus('ready');
      gsi.prompt();
    }
  }

  return (
    <section className="grid gap-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)]">
      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setGsiLoadFailed(false)}
          onError={() => setGsiLoadFailed(true)}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--foreground)]">{authUi.oauthTitle}</h2>
          <p className="text-[12px] text-[var(--muted-foreground)]">{authUi.oauthHint}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={status === 'pending'}
          onClick={() => void signInWithGoogle()}
          className="w-full sm:w-auto"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4-3.1Z" />
            <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z" />
          </svg>
          <span>{copy.continueWithGoogle}</span>
        </Button>
      </div>
      {status === 'ready' && (
        <p className="text-[12px] font-medium text-[var(--primary)]">{authUi.oauthChooseAccount}</p>
      )}
      <div ref={googleButtonRef} />
      {status === 'unconfigured' && (
        <p role="status" className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--muted)] px-3.5 py-2 text-[13px] text-[var(--muted-foreground)]">
          {copy.oauthPending}
        </p>
      )}
      {status === 'conflict' && (
        <p role="alert" className="rounded-[var(--radius-md)] border border-[var(--status-changes-border)] bg-[var(--status-changes-bg)] px-3.5 py-2 text-[13px] font-medium text-[var(--status-changes-fg)]">
          {authUi.oauthEmailConflict}
        </p>
      )}
      {status === 'error' && (
        <p role="alert" className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2 text-[13px] text-[var(--status-rejected-fg)]">
          {resolveErrorText()}
        </p>
      )}
    </section>
  );
}
