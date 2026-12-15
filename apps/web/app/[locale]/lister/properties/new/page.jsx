import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {notFound, redirect} from 'next/navigation';
import Script from 'next/script';
import {getCategories} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {PhoneEgyptInput, SelectField} from '@makani/ui/components/form-fields';
import {PhoneIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {AccountForm} from '../../../account/form.jsx';
import {OtpVerifySection} from '../../../account/otp-verify-section.jsx';
import {account, apiOptions} from '../../../account/session.mjs';
import {ListingFrame, propertyCopy} from '../../frame.jsx';
import Start from './start.jsx';

export const dynamic = 'force-dynamic';

/** @param {{params: Promise<{locale: string}>}} props */
export default async function Page({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const t = propertyCopy(locale);
  const addPropertyPath = `/${locale}/lister/properties/new`;

  const user = await account();
  if (!user) {
    redirect(`/${locale}/account?returnUrl=${encodeURIComponent(addPropertyPath)}`);
  }

  const canPublish = (user.role === 'LISTER' && user.phoneVerified) || user.role === 'ADMIN';
  if (canPublish) {
    const categories = await getCategories(apiOptions).catch(() => null);
    return (
      <ListingFrame locale={locale}>
        {categories?.status === 200
          ? <Start locale={locale} t={t} categories={categories.data} />
          : <p>{t.error}</p>}
      </ListingFrame>
    );
  }

  const needsOnboarding = user.role === 'SEEKER' || (user.role === 'LISTER' && !user.phoneVerified);
  if (!needsOnboarding) {
    return <ListingFrame locale={locale}><p>{t.noAccess}</p></ListingFrame>;
  }

  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;
  const jar = await cookies();
  const siteKey = process.env.TURNSTILE_SITE_KEY;

  return (
    <ListingFrame locale={locale}>
      <Card className="grid gap-6 p-6">
        <header className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={user.phoneVerified ? 'published' : 'brand'}>
              {user.phoneVerified ? authUi.step2Badge : authUi.step1Badge}
            </StatusBadge>
            <StatusBadge status={user.phoneVerified ? 'published' : 'pending'}>
              {user.phoneVerified ? authUi.phoneVerifiedBadge : authUi.phonePendingBadge}
            </StatusBadge>
          </div>
          <h1 className="text-[24px] font-bold text-[var(--foreground)]">{authUi.addPropertyGateTitle}</h1>
          <p className="text-[14px] text-[var(--muted-foreground)]">{authUi.addPropertyGateSubtitle}</p>
        </header>

        {!user.phoneVerified ? (
          <section className="grid gap-5 border-t border-[var(--border)] pt-5">
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <PhoneIcon size={18} className="text-[var(--primary)]" />
                <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.step1Title}</h2>
              </div>
              <p className="text-[14px] text-[var(--muted-foreground)]">{authUi.step1Desc}</p>
            </div>

            <AccountForm locale={locale} action="requestPhone" label={copy.sendCode} variant="primary" size="lg" bare>
              <PhoneEgyptInput
                label={copy.phone}
                name="phone"
                required
                hint={authUi.phoneHint}
              />
              {siteKey && (
                <>
                  <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
                  <div className="cf-turnstile" data-sitekey={siteKey} data-action="verify-phone" />
                </>
              )}
            </AccountForm>

            {jar.has('makani_phone_challenge') && (() => {
              const expiresAt = jar.get('makani_phone_expires')?.value || new Date(0).toISOString();
              const sendCount = Math.max(1, Number.parseInt(jar.get('makani_phone_attempts')?.value ?? '1', 10) || 1);
              return (
                <OtpVerifySection
                  key={expiresAt}
                  locale={locale}
                  expiresAt={expiresAt}
                  sendCount={sendCount}
                  siteKey={siteKey}
                />
              );
            })()}
          </section>
        ) : (
          <section className="grid gap-5 border-t border-[var(--border)] pt-5">
            <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] p-3.5 text-[14px] font-medium text-[var(--status-published-fg)]">
              <ShieldCheckIcon size={20} />
              <span>{authUi.phoneVerifiedBadge}</span>
            </div>

            <div className="grid gap-1">
              <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.step2Title}</h2>
              <p className="text-[14px] text-[var(--muted-foreground)]">{authUi.step2Desc}</p>
            </div>

            <AccountForm locale={locale} action="upgrade" label={copy.upgrade} variant="primary" size="lg" bare>
              <input type="hidden" name="key" value={randomUUID()} />
              <SelectField label={copy.listerType} name="listerType" defaultValue="OWNER">
                <option value="OWNER">{copy.owner}</option>
                <option value="BROKER">{copy.broker}</option>
                <option value="DEVELOPER">{copy.developer}</option>
              </SelectField>
            </AccountForm>
          </section>
        )}
      </Card>
    </ListingFrame>
  );
}
