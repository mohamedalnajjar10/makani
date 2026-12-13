import propertyLabels from '@makani/i18n/property.json';
import viewingCopy from '@makani/i18n/viewings.json';
import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import Script from 'next/script';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {InputField, PhoneEgyptInput, SelectField} from '@makani/ui/components/form-fields';
import {LockIcon, MonitorIcon, PhoneIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {MakaniLogo} from '@makani/ui/components/logo';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {WebHeader} from '@makani/ui/components/web-header';
import {AccountForm} from './form.jsx';
import {OAuthButtons} from './oauth-buttons.jsx';
import {OtpVerifySection} from './otp-verify-section.jsx';
import {account, activeSessions} from './session.mjs';

/**
 * Formats an ISO timestamp in Africa/Cairo timezone with Western Arabic numerals.
 * @param {string} iso
 * @param {'ar' | 'en'} locale
 */
function formatCairoDate(iso, locale) {
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      timeZone: 'Africa/Cairo',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** @param {{params: Promise<{locale: string}>}} props */
export default async function AccountPage({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const user = await account();
  const sessions = user ? await activeSessions() : [];
  const jar = await cookies();
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_IDS?.split(',')[0]?.trim();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <WebHeader
        LinkComponent={Link}
        brandName={dict.web}
        brandHref={`/${locale}`}
        locale={locale}
        switchLocaleHref={`/${otherLocale}/account`}
        switchLocaleLabel={dict.nav.switchLocale}
        navItems={[
          {label: dict.nav.home, href: `/${locale}`},
          {label: dict.nav.categories, href: `/${locale}#categories`},
          {label: dict.nav.governorates, href: `/${locale}#governorates`},
        ]}
        accountHref={`/${locale}/account`}
        accountLabel={copy.account}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-10">
        {!user ? (
          /* Figma Screen 1.1: Split-Screen Auth & Google OAuth */
          <div className="grid gap-6 lg:grid-cols-[0.88fr_1.12fr] lg:items-start">
            <aside className="relative overflow-hidden rounded-[var(--radius-xl)] bg-[var(--pine-900)] p-7 text-white shadow-[var(--shadow-floating)] sm:p-8">
              <div className="flex items-center gap-3">
                <MakaniLogo size={44} />
                <div>
                  <div className="text-[20px] font-bold text-white">{dict.web}</div>
                  <div className="text-[12px] text-[var(--pine-200)]">{authUi.splitEyebrow}</div>
                </div>
              </div>

              <h1 className="mt-6 text-[28px] font-bold leading-[1.35] text-white">
                {copy.account}
              </h1>
              <p className="mt-2 text-[17px] font-semibold leading-[1.45] text-[var(--pine-100)]">
                {authUi.splitTitle}
              </p>
              <p className="mt-2 text-[14px] leading-[1.6] text-white/80">
                {authUi.splitSubtitle}
              </p>

              <ul className="mt-6 grid gap-3 text-[14px] text-[var(--pine-100)]">
                {[authUi.bullet1, authUi.bullet2, authUi.bullet3].map(point => (
                  <li key={point} className="flex items-start gap-2.5">
                    <ShieldCheckIcon size={18} className="mt-0.5 text-[var(--gold-300)]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-7 grid grid-cols-3 gap-2.5 rounded-[var(--radius-lg)] bg-[var(--pine-800)]/80 p-3.5 text-center text-[12px] font-semibold text-white">
                <div>{authUi.statCats}</div>
                <div className="border-x border-white/15 px-1">{authUi.statTree}</div>
                <div>{authUi.statOtp}</div>
              </div>
            </aside>

            <div className="grid gap-5">
              {jar.has('makani_refresh') && (
                <AccountForm locale={locale} action="refresh" label={copy.refresh} variant="secondary" size="md" />
              )}

              <OAuthButtons locale={locale} googleClientId={googleClientId} />

              <div className="grid gap-5 md:grid-cols-2">
                <AccountForm
                  locale={locale}
                  action="login"
                  label={copy.login}
                  title={authUi.loginCardTitle}
                  subtitle={authUi.loginCardSubtitle}
                  variant="primary"
                  size="lg"
                  fullWidth
                >
                  <InputField
                    label={copy.email}
                    type="email"
                    name="email"
                    required
                    dir="ltr"
                    autoComplete="email"
                    placeholder="name@example.com"
                  />
                  <InputField
                    label={copy.password}
                    type="password"
                    name="password"
                    required
                    dir="ltr"
                    autoComplete="current-password"
                  />
                </AccountForm>

                <AccountForm
                  locale={locale}
                  action="register"
                  label={copy.register}
                  title={authUi.registerCardTitle}
                  subtitle={authUi.registerCardSubtitle}
                  variant="secondary"
                  size="lg"
                  fullWidth
                >
                  <input type="hidden" name="key" value={randomUUID()} />
                  <InputField
                    label={copy.fullName}
                    name="fullName"
                    required
                    autoComplete="name"
                  />
                  <InputField
                    label={copy.email}
                    type="email"
                    name="email"
                    required
                    dir="ltr"
                    autoComplete="email"
                    placeholder="name@example.com"
                  />
                  <InputField
                    label={copy.password}
                    type="password"
                    name="password"
                    required
                    minLength={12}
                    dir="ltr"
                    autoComplete="new-password"
                    hint={authUi.passwordHint}
                  />
                  <p className="text-[12px] leading-[1.45] text-[var(--muted-foreground)]">
                    {authUi.privacyLawNote}
                  </p>
                </AccountForm>
              </div>
            </div>
          </div>
        ) : (
          /* Figma Screens 1.2 (+20 OTP & Upgrade) & 1.3 (Account Settings & Active Sessions) */
          <div className="grid gap-6">
            {/* Profile Header Banner */}
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-xl)] bg-[var(--pine-900)] px-6 py-6 text-white shadow-[var(--shadow-card)] sm:px-8">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--pine-800)] text-[22px] font-bold text-[var(--gold-300)] ring-2 ring-[var(--pine-200)]/40">
                  {user.fullName.slice(0, 1)}
                </div>
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[22px] font-bold text-white">{copy.account}</h1>
                    <Link href={`/${locale}/favorites`} className="w-fit text-white underline">{dict.favorites.title}</Link>
                    <Link href={`/${locale}/saved-searches`} className="w-fit text-white underline">{dict.savedSearches.title}</Link>
                    <Link href={`/${locale}/viewings`} className="w-fit text-white underline">{viewingCopy[locale].title}</Link>
                    <StatusBadge status="published">{authUi.signedInBadge}</StatusBadge>
                    <StatusBadge status={user.phoneVerified ? 'published' : 'pending'}>
                      {user.phoneVerified ? authUi.phoneVerifiedBadge : authUi.phonePendingBadge}
                    </StatusBadge>
                  </div>
                  <p className="text-[15px] text-[var(--pine-100)]">
                    <b className="text-white">{user.fullName}</b> · {user.role === 'LISTER' ? copy.lister : copy.seeker}
                  </p>
                </div>
              </div>

              <AccountForm locale={locale} action="logout" label={copy.logout} variant="destructive" size="md" bare />
            </section>

            {/* Figma Screen 1.2: Two-Step Verification & Lister Upgrade */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Step 1: +20 Phone OTP */}
              <Card className="grid content-start gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid gap-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={user.phoneVerified ? 'published' : 'brand'}>{authUi.step1Badge}</StatusBadge>
                      <PhoneIcon size={18} className="text-[var(--primary)]" />
                    </div>
                    <h2 className="mt-1 text-[20px] font-semibold text-[var(--foreground)]">{authUi.step1Title}</h2>
                    <p className="text-[14px] text-[var(--muted-foreground)]">{authUi.step1Desc}</p>
                  </div>
                </div>

                {!user.phoneVerified ? (
                  <div className="grid gap-5">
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
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] p-4 text-[14px] font-medium text-[var(--status-published-fg)]">
                    <ShieldCheckIcon size={22} />
                    <span>{authUi.phoneVerifiedBadge}</span>
                  </div>
                )}
              </Card>

              {/* Step 2: Upgrade to Lister */}
              <Card className="grid content-start gap-5">
                <div className="grid gap-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={user.role === 'LISTER' ? 'published' : 'featured'}>{authUi.step2Badge}</StatusBadge>
                  </div>
                  <h2 className="mt-1 text-[20px] font-semibold text-[var(--foreground)]">{authUi.step2Title}</h2>
                  <p className="text-[14px] text-[var(--muted-foreground)]">{authUi.step2Desc}</p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3.5">
                    <div className="text-[14px] font-semibold text-[var(--foreground)]">{copy.owner}</div>
                    <p className="mt-1 text-[12px] leading-[1.45] text-[var(--muted-foreground)]">{authUi.ownerDesc}</p>
                  </div>
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3.5">
                    <div className="text-[14px] font-semibold text-[var(--foreground)]">{copy.broker}</div>
                    <p className="mt-1 text-[12px] leading-[1.45] text-[var(--muted-foreground)]">{authUi.brokerDesc}</p>
                  </div>
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3.5">
                    <div className="text-[14px] font-semibold text-[var(--foreground)]">{copy.developer}</div>
                    <p className="mt-1 text-[12px] leading-[1.45] text-[var(--muted-foreground)]">{authUi.developerDesc}</p>
                  </div>
                </div>

                {user.phoneVerified && user.role === 'SEEKER' ? (
                  <AccountForm locale={locale} action="upgrade" label={copy.upgrade} variant="primary" size="lg" bare>
                    <input type="hidden" name="key" value={randomUUID()} />
                    <SelectField label={copy.listerType} name="listerType" defaultValue="OWNER">
                      <option value="OWNER">{copy.owner}</option>
                      <option value="BROKER">{copy.broker}</option>
                      <option value="DEVELOPER">{copy.developer}</option>
                    </SelectField>
                  </AccountForm>
                ) : user.role === 'LISTER' ? (
                  <div className="grid gap-1 rounded-[var(--radius-lg)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] p-4 text-[var(--status-published-fg)]">
                    <div className="text-[15px] font-semibold">{authUi.listerReadyTitle}</div>
                    <div className="text-[13px]">{authUi.listerReadyDesc}</div><a className="font-semibold underline" href={'/'+locale+'/lister/dashboard'}>{propertyLabels[locale].dashboard}</a>
                  </div>
                ) : (
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]/60 p-4 text-[13px] text-[var(--muted-foreground)]">
                    {authUi.step1Desc}
                  </div>
                )}
              </Card>
            </div>

            {/* Figma Screen 1.3: Account Preferences & Active Sessions */}
            <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
              <Card className="grid content-start gap-4">
                <div className="flex items-center gap-2 text-[var(--primary)]">
                  <LockIcon size={18} />
                  <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.settingsTitle}</h2>
                </div>
                <AccountForm locale={locale} action="updateProfile" label={authUi.saveProfile} variant="outline" size="sm" bare>
                  <InputField label={copy.fullName} name="fullName" defaultValue={user.fullName} required minLength={2} maxLength={120} />
                </AccountForm>
                <div className="rounded-[var(--radius-lg)] border border-[var(--primary)]/30 bg-[var(--accent)] p-4">
                  <div className="text-[14px] font-semibold text-[var(--primary)]">{authUi.numeralsTitle}</div>
                  <div className="mt-1.5 font-mono text-[14px] font-semibold text-[var(--foreground)]">
                    {authUi.numeralsWestern}
                  </div>
                  <p className="mt-1 text-[12px] leading-[1.5] text-[var(--muted-foreground)]">
                    {authUi.numeralsNote}
                  </p>
                </div>
                <p className="text-[12px] leading-[1.55] text-[var(--muted-foreground)]">
                  {authUi.privacyLawNote}
                </p>
                <AccountForm locale={locale} action="deleteAccount" label={authUi.deleteAccount}
                  subtitle={authUi.deleteAccountDescription} variant="destructive" size="sm" bare>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="confirmDeletion" required />
                    {authUi.deleteAccountConfirm}
                  </label>
                </AccountForm>
              </Card>

              <Card className="grid content-start gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.sessionsTitle}</h2>
                    <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.sessionsDesc}</p>
                  </div>
                  {sessions.length > 0 && (
                    <AccountForm
                      locale={locale}
                      action="logoutAll"
                      label={authUi.logoutAll}
                      variant="outline"
                      size="sm"
                      bare
                    />
                  )}
                </div>

                {sessions.length > 0 ? (
                  <div className="grid gap-2.5">
                    {sessions.map(session => {
                      const platformLabel = session.platform === 'IOS'
                        ? authUi.sessionPlatformIos
                        : session.platform === 'ANDROID'
                          ? authUi.sessionPlatformAndroid
                          : authUi.sessionPlatformWeb;
                      return (
                        <div
                          key={session.sessionId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--card)] text-[var(--primary)] shadow-[var(--shadow-subtle)]">
                              <MonitorIcon size={18} />
                            </span>
                            <div>
                              <div className="text-[14px] font-semibold text-[var(--foreground)]">{platformLabel}</div>
                              <div className="text-[12px] text-[var(--muted-foreground)]">
                                {authUi.sessionCreated}: {formatCairoDate(session.createdAt, locale)} • {authUi.sessionExpires}: {formatCairoDate(session.expiresAt, locale)}
                              </div>
                            </div>
                          </div>
                          <AccountForm
                            locale={locale}
                            action="revokeSession"
                            label={authUi.revokeSession}
                            variant="outline"
                            size="sm"
                            bare
                          >
                            <input type="hidden" name="sessionId" value={session.sessionId} />
                          </AccountForm>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.sessionsEmpty}</p>
                )}
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
