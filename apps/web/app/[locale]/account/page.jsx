import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {account} from './session.mjs';
import {AccountForm} from './form.jsx';
import {OAuthButtons} from './oauth-buttons.jsx';
import '@makani/ui/styles.css';

const field = 'mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5';

/** @param {{params: Promise<{locale: string}>}} props */
export default async function AccountPage({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const copy = messages[locale].identity;
  const user = await account();
  const jar = await cookies();
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_IDS?.split(',')[0]?.trim();
  const appleClientId = process.env.NEXT_PUBLIC_APPLE_CLIENT_ID || process.env.APPLE_CLIENT_IDS?.split(',')[0]?.trim();
  const appleRedirectUri = process.env.NEXT_PUBLIC_APPLE_REDIRECT_URI;

  return <main className="mx-auto grid max-w-2xl gap-5 px-4 py-10">
    <h1 className="text-3xl font-bold text-teal-900">{copy.account}</h1>
    {!user && <>
      {jar.has('makani_refresh') && <AccountForm locale={locale} action="refresh" label={copy.refresh} />}
      <OAuthButtons locale={locale} googleClientId={googleClientId} appleClientId={appleClientId} appleRedirectUri={appleRedirectUri} />
      <AccountForm locale={locale} action="login" label={copy.login}>
        <label>{copy.email}<input type="email" name="email" required autoComplete="email" className={field} /></label>
        <label>{copy.password}<input type="password" name="password" required autoComplete="current-password" className={field} /></label>
      </AccountForm>
      <AccountForm locale={locale} action="register" label={copy.register}>
        <input type="hidden" name="key" value={randomUUID()} />
        <label>{copy.fullName}<input name="fullName" required autoComplete="name" className={field} /></label>
        <label>{copy.email}<input type="email" name="email" required autoComplete="email" className={field} /></label>
        <label>{copy.password}<input type="password" name="password" required minLength={12} autoComplete="new-password" className={field} /></label>
      </AccountForm>
    </>}
    {user && <>
      <p><b>{user.fullName}</b> · {user.role === 'LISTER' ? copy.lister : copy.seeker}</p>
      {!user.phoneVerified && <>
        <AccountForm locale={locale} action="requestPhone" label={copy.sendCode}>
          <label>{copy.phone}<input type="tel" name="phone" dir="ltr" required autoComplete="tel" placeholder="+20" className={field} /></label>
          {siteKey && <>
            <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
            <div className="cf-turnstile" data-sitekey={siteKey} data-action="verify-phone" />
          </>}
        </AccountForm>
        {jar.has('makani_phone_challenge') && <AccountForm locale={locale} action="verifyPhone" label={copy.verifyPhone}>
          <label>{copy.code}<input name="code" required dir="ltr" inputMode="numeric" pattern="[0-9]{6}"
            autoComplete="one-time-code" className={field} /></label>
        </AccountForm>}
      </>}
      {user.phoneVerified && user.role === 'SEEKER' && <AccountForm locale={locale} action="upgrade" label={copy.upgrade}>
        <input type="hidden" name="key" value={randomUUID()} />
        <label>{copy.listerType}<select name="listerType" className={field}>
          <option value="OWNER">{copy.owner}</option>
          <option value="BROKER">{copy.broker}</option>
          <option value="DEVELOPER">{copy.developer}</option>
        </select></label>
      </AccountForm>}
      <AccountForm locale={locale} action="logout" label={copy.logout} />
    </>}
  </main>;
}
