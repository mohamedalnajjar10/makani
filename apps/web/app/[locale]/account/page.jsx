import {randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import Script from 'next/script';
import {
  listFavorites,
  listListerViewings,
  listProperties,
  listSavedSearches,
  listSeekerViewings,
} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import propertyLabels from '@makani/i18n/property.json';
import viewingCopy from '@makani/i18n/viewings.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {InputField, PhoneEgyptInput, SelectField} from '@makani/ui/components/form-fields';
import {
  BuildingIcon,
  CalendarIcon,
  HeartIcon,
  LockIcon,
  MonitorIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
} from '@makani/ui/components/icons';
import {MakaniLogo} from '@makani/ui/components/logo';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {AppLink} from '#components/app-link';
import {SiteWebHeader} from '#components/site-web-header';
import {AccountDashboard} from './account-dashboard.jsx';
import {AuthPortal} from './auth-portal.jsx';
import {AccountForm} from './form.jsx';
import {OtpVerifySection} from './otp-verify-section.jsx';
import {account, activeSessions, authenticatedOptions, sanitizeReturnUrl} from './session.mjs';

export const dynamic = 'force-dynamic';

/**
 * Formats an ISO timestamp in Cairo timezone with Western Arabic numerals.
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

/**
 * Maps a property listing status to a StatusBadge tone.
 * @param {string} status
 * @returns {'published' | 'pending' | 'changes' | 'rejected' | 'sold' | 'brand'}
 */
function listingBadgeTone(status) {
  if (status === 'PUBLISHED') return 'published';
  if (status === 'PENDING_REVIEW') return 'pending';
  if (status === 'CHANGES_REQUESTED') return 'changes';
  if (status === 'REJECTED' || status === 'SUSPENDED') return 'rejected';
  if (status === 'SOLD' || status === 'RENTED' || status === 'EXPIRED' || status === 'ARCHIVED') return 'sold';
  return 'brand';
}

/**
 * Maps a viewing status to a StatusBadge tone.
 * @param {string} status
 * @returns {'published' | 'pending' | 'changes' | 'rejected' | 'brand'}
 */
function viewingBadgeTone(status) {
  if (status === 'CONFIRMED') return 'published';
  if (status === 'REQUESTED') return 'pending';
  if (status === 'ALTERNATIVE_PROPOSED' || status === 'PROPOSED' || status === 'RESCHEDULED') return 'changes';
  if (status === 'CANCELLED' || status === 'DECLINED') return 'rejected';
  return 'brand';
}

/**
 * Safely reads a flat string label from property i18n dictionary.
 * @param {Record<string, unknown>} dict
 * @param {string} key
 */
function propertyText(dict, key) {
  const value = dict[key];
  return typeof value === 'string' ? value : key;
}

/**
 * @param {{
 *   params: Promise<{locale: string}>,
 *   searchParams?: Promise<{returnUrl?: string | string[], tab?: string | string[], section?: string | string[]}>,
 * }} props
 */
export default async function AccountPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;
  const propCopy = propertyLabels[locale];
  const viewLabels = viewingCopy[locale];

  const rawQuery = searchParams ? await searchParams : undefined;
  const rawReturn = Array.isArray(rawQuery?.returnUrl) ? rawQuery.returnUrl[0] : rawQuery?.returnUrl;
  const returnUrl = sanitizeReturnUrl(rawReturn, locale);
  const rawTab = Array.isArray(rawQuery?.tab) ? rawQuery.tab[0] : rawQuery?.tab;
  const initialAuthTab = rawTab === 'register' ? 'register' : 'login';
  const rawSection = Array.isArray(rawQuery?.section) ? rawQuery.section[0] : rawQuery?.section;
  /** @type {'profile' | 'listings' | 'viewings' | 'favorites' | 'security'} */
  const initialSection =
    rawSection === 'listings'
    || rawSection === 'viewings'
    || rawSection === 'favorites'
    || rawSection === 'security'
      ? rawSection
      : 'profile';

  const user = await account();
  const jar = await cookies();
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_IDS?.split(',')[0]?.trim();

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--background)]">
        <SiteWebHeader locale={locale} switchPath="/account" activeNav="account" viewer={null} />

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 lg:px-10">
          <div className="grid gap-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-start">
            {/* Brand Trust Panel */}
            <aside className="relative overflow-hidden rounded-[var(--radius-xl)] bg-gradient-to-br from-[var(--pine-900)] via-[var(--pine-900)] to-[var(--pine-950)] p-6 text-white shadow-[var(--shadow-floating)] sm:p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -end-20 -top-20 h-60 w-60 rounded-full bg-[var(--pine-800)]/60 blur-3xl"
              />
              <div className="relative grid gap-5">
                <div className="flex items-center gap-3">
                  <MakaniLogo size={44} />
                  <div>
                    <div className="text-[20px] font-bold text-white">{dict.web}</div>
                    <div className="text-[12px] font-medium text-[var(--gold-300)]">{authUi.splitEyebrow}</div>
                  </div>
                </div>

                <div className="grid gap-2">
                  <h1 className="text-[26px] font-bold leading-[1.3] text-white sm:text-[30px]">
                    {copy.account}
                  </h1>
                  <p className="text-[16px] font-semibold leading-[1.45] text-[var(--pine-100)]">
                    {authUi.splitTitle}
                  </p>
                  <p className="text-[14px] leading-[1.6] text-white/80">
                    {authUi.splitSubtitle}
                  </p>
                </div>

                <ul className="hidden gap-3 text-[14px] text-[var(--pine-100)] sm:grid">
                  {[authUi.bullet1, authUi.bullet2, authUi.bullet3].map(point => (
                    <li key={point} className="flex items-start gap-2.5">
                      <ShieldCheckIcon size={18} className="mt-0.5 text-[var(--gold-300)]" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="hidden grid-cols-3 gap-2.5 rounded-[var(--radius-lg)] border border-white/10 bg-[var(--pine-800)]/75 p-3.5 text-center text-[12px] font-semibold text-white sm:grid">
                  <div>{authUi.statCats}</div>
                  <div className="border-x border-white/15 px-1">{authUi.statTree}</div>
                  <div>{authUi.statOtp}</div>
                </div>
              </div>
            </aside>

            {/* Tabbed Login / Register + Google OAuth */}
            <AuthPortal
              locale={locale}
              googleClientId={googleClientId}
              returnUrl={returnUrl}
              hasRefreshCookie={jar.has('makani_refresh')}
              registerKey={randomUUID()}
              initialTab={initialAuthTab}
            />
          </div>
        </main>
      </div>
    );
  }

  // Signed-in dashboard data fetch (parallel, graceful fallbacks)
  const authOpts = await authenticatedOptions();
  const [sessions, favoritesRes, savedSearchesRes, seekerViewingsRes, listingsRes, listerViewingsRes] = await Promise.all([
    activeSessions(),
    listFavorites(undefined, authOpts).catch(() => null),
    listSavedSearches(undefined, authOpts).catch(() => null),
    listSeekerViewings(undefined, authOpts).catch(() => null),
    user.role === 'LISTER' ? listProperties(undefined, authOpts).catch(() => null) : Promise.resolve(null),
    user.role === 'LISTER' ? listListerViewings(undefined, authOpts).catch(() => null) : Promise.resolve(null),
  ]);

  const favoriteItems = favoritesRes?.status === 200 ? favoritesRes.data.items : [];
  const savedSearchItems = savedSearchesRes?.status === 200 ? savedSearchesRes.data.items : [];
  const seekerViewings = seekerViewingsRes?.status === 200 ? seekerViewingsRes.data.items : [];
  const listerViewings = listerViewingsRes?.status === 200 ? listerViewingsRes.data.items : [];
  const listerData = listingsRes?.status === 200 ? listingsRes.data : null;
  const listerItems = listerData?.items ?? [];

  const totalListingsCount = listerData
    ? Object.values(listerData.stats || {}).reduce((sum, n) => sum + (Number(n) || 0), 0)
    : 0;
  const totalViewingsCount = seekerViewings.length + listerViewings.length;

  /* Section 1: Profile & Verification */
  const profileContent = (
    <div className="grid gap-6">
      <Card className="grid gap-5 p-6">
        <div className="grid gap-1">
          <h2 className="text-[19px] font-semibold text-[var(--foreground)]">{authUi.profileSectionTitle}</h2>
          <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.profileSectionDesc}</p>
        </div>

        <AccountForm locale={locale} action="updateProfile" label={authUi.saveProfile} variant="primary" size="md" bare>
          <InputField
            label={copy.fullName}
            name="fullName"
            defaultValue={user.fullName}
            required
            minLength={2}
            maxLength={120}
          />
        </AccountForm>

        <div className="rounded-[var(--radius-lg)] border border-[var(--primary)]/20 bg-[var(--accent)]/60 p-4">
          <div className="text-[13px] font-semibold text-[var(--primary)]">{authUi.numeralsTitle}</div>
          <div className="mt-1 font-mono text-[14px] font-semibold text-[var(--foreground)]">
            {authUi.numeralsWestern}
          </div>
          <p className="mt-1 text-[12px] leading-[1.5] text-[var(--muted-foreground)]">
            {authUi.numeralsNote}
          </p>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Step 1: Egyptian Phone Verification */}
        <Card className="grid content-start gap-5 p-6">
          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <StatusBadge status={user.phoneVerified ? 'published' : 'brand'}>{authUi.step1Badge}</StatusBadge>
              <PhoneIcon size={17} className="text-[var(--primary)]" />
            </div>
            <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.step1Title}</h2>
            <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">{authUi.step1Desc}</p>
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
              <ShieldCheckIcon size={20} />
              <span>{authUi.phoneVerifiedBadge}</span>
            </div>
          )}
        </Card>

        {/* Step 2: Upgrade to Lister */}
        <Card className="grid content-start gap-5 p-6">
          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <StatusBadge status={user.role === 'LISTER' ? 'published' : 'featured'}>{authUi.step2Badge}</StatusBadge>
              <BuildingIcon size={17} className="text-[var(--primary)]" />
            </div>
            <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.step2Title}</h2>
            <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">{authUi.step2Desc}</p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[13px] font-semibold text-[var(--foreground)]">{copy.owner}</div>
              <p className="mt-1 text-[12px] leading-[1.45] text-[var(--muted-foreground)]">{authUi.ownerDesc}</p>
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[13px] font-semibold text-[var(--foreground)]">{copy.broker}</div>
              <p className="mt-1 text-[12px] leading-[1.45] text-[var(--muted-foreground)]">{authUi.brokerDesc}</p>
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[13px] font-semibold text-[var(--foreground)]">{copy.developer}</div>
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
            <div className="grid gap-2 rounded-[var(--radius-lg)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] p-4 text-[var(--status-published-fg)]">
              <div className="text-[15px] font-semibold">{authUi.listerReadyTitle}</div>
              <div className="text-[13px]">{authUi.listerReadyDesc}</div>
              <div className="mt-1 flex flex-wrap gap-3">
                <AppLink variant="inline" href={`/${locale}/lister/dashboard`}>{propCopy.dashboard}</AppLink>
                <AppLink variant="inline" href={`/${locale}/lister/plans`}>{authUi.listingsPlansLink}</AppLink>
              </div>
            </div>
          ) : (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]/60 p-4 text-[13px] text-[var(--muted-foreground)]">
              {authUi.step1Desc}
            </div>
          )}
        </Card>
      </div>
    </div>
  );

  /* Section 2: My Listings & Properties */
  const listingsContent = user.role === 'LISTER' ? (
    <Card className="grid gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-[19px] font-semibold text-[var(--foreground)]">{authUi.listingsSectionTitle}</h2>
          <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.listingsSectionDesc}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/${locale}/lister/properties/new`} className={buttonClasses({variant: 'primary', size: 'sm'})}>
            <PlusIcon size={15} />
            <span>{authUi.listingsAddCta}</span>
          </Link>
          <Link href={`/${locale}/lister/dashboard`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
            {authUi.listingsManageAll}
          </Link>
          <Link href={`/${locale}/lister/plans`} className={buttonClasses({variant: 'ghost', size: 'sm'})}>
            {authUi.listingsPlansLink}
          </Link>
        </div>
      </div>

      {listerData && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {/** @type {const} */ (['PUBLISHED', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'DRAFT']).map(key => (
            <div key={key} className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-3.5">
              <div className="text-[12px] text-[var(--muted-foreground)]">{propCopy[key]}</div>
              <div className="mt-1 font-mono text-[22px] font-bold text-[var(--foreground)] tabular-nums">
                {listerData.stats[key] ?? 0}
              </div>
            </div>
          ))}
        </div>
      )}

      {listerItems.length > 0 ? (
        <div className="grid gap-3">
          {listerItems.slice(0, 6).map(item => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-4"
            >
              <div className="grid gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <AppLink variant="cardTitle" href={`/${locale}/lister/properties/${item.id}/edit`}>
                    {item.editor?.content.title || item.ref}
                  </AppLink>
                  <StatusBadge status={listingBadgeTone(item.status)}>
                    {propertyText(propCopy, item.status)}
                  </StatusBadge>
                </div>
                <div className="text-[12px] text-[var(--muted-foreground)]">
                  {propertyText(propCopy, item.purpose)} · <span className="font-mono">{item.ref}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/${locale}/lister/properties/${item.id}/edit`}
                  className={buttonClasses({variant: 'outline', size: 'sm'})}
                >
                  {propCopy.EDIT}
                </Link>
                {item.status === 'PUBLISHED' && (
                  <Link
                    href={`/${locale}/property/${item.ref}`}
                    className={buttonClasses({variant: 'secondary', size: 'sm'})}
                  >
                    {propCopy.public}
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] bg-[var(--background)]/60 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
            <BuildingIcon size={22} />
          </span>
          <h3 className="text-[16px] font-semibold text-[var(--foreground)]">{authUi.listingsEmptyTitle}</h3>
          <p className="max-w-md text-[13px] text-[var(--muted-foreground)]">{authUi.listingsEmptyDesc}</p>
          <Link href={`/${locale}/lister/properties/new`} className={buttonClasses({variant: 'primary', size: 'md'})}>
            <PlusIcon size={16} />
            <span>{authUi.listingsAddCta}</span>
          </Link>
        </div>
      )}
    </Card>
  ) : (
    <Card className="flex flex-col items-center gap-4 p-8 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
        <BuildingIcon size={26} />
      </span>
      <div className="grid max-w-lg gap-1.5">
        <h2 className="text-[20px] font-semibold text-[var(--foreground)]">{authUi.listingsSeekerTitle}</h2>
        <p className="text-[14px] leading-relaxed text-[var(--muted-foreground)]">{authUi.listingsSeekerDesc}</p>
      </div>
      <Link href={`/${locale}/lister/properties/new`} className={buttonClasses({variant: 'primary', size: 'lg'})}>
        <PlusIcon size={17} />
        <span>{authUi.listingsSeekerCta}</span>
      </Link>
    </Card>
  );

  /* Section 3: Viewing Requests */
  const viewingsContent = (
    <Card className="grid gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-[19px] font-semibold text-[var(--foreground)]">{authUi.viewingsSectionTitle}</h2>
          <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.viewingsSectionDesc}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/${locale}/viewings`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
            {authUi.viewingsManageAll}
          </Link>
          {user.role === 'LISTER' && (
            <Link href={`/${locale}/lister/leads`} className={buttonClasses({variant: 'secondary', size: 'sm'})}>
              {authUi.viewingsIncomingTitle}
            </Link>
          )}
        </div>
      </div>

      {totalViewingsCount === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] bg-[var(--background)]/60 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
            <CalendarIcon size={22} />
          </span>
          <h3 className="text-[16px] font-semibold text-[var(--foreground)]">{authUi.viewingsEmptyTitle}</h3>
          <p className="max-w-md text-[13px] text-[var(--muted-foreground)]">{authUi.viewingsEmptyDesc}</p>
          <Link href={`/${locale}/search`} className={buttonClasses({variant: 'primary', size: 'md'})}>
            {authUi.viewingsBrowseCta}
          </Link>
        </div>
      ) : (
        <div className="grid gap-5">
          {listerViewings.length > 0 && (
            <div className="grid gap-2.5">
              <h3 className="text-[14px] font-semibold text-[var(--foreground)]">{authUi.viewingsIncomingTitle}</h3>
              {listerViewings.slice(0, 5).map(row => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5"
                >
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <AppLink variant="cardTitle" href={`/${locale}/viewings/${row.id}`}>
                        <span className="font-mono">{row.ref}</span>
                      </AppLink>
                      <StatusBadge status={viewingBadgeTone(row.status)}>
                        {viewLabels.actions[row.status]}
                      </StatusBadge>
                    </div>
                    {row.confirmedStartsAt && (
                      <p className="text-[12px] text-[var(--muted-foreground)]">
                        {formatCairoDate(row.confirmedStartsAt, locale)} · {viewLabels.timezone}
                      </p>
                    )}
                  </div>
                  <Link href={`/${locale}/viewings/${row.id}`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
                    {dict.search.viewDetails}
                  </Link>
                </div>
              ))}
            </div>
          )}

          {seekerViewings.length > 0 && (
            <div className="grid gap-2.5">
              <h3 className="text-[14px] font-semibold text-[var(--foreground)]">{authUi.viewingsOutgoingTitle}</h3>
              {seekerViewings.slice(0, 5).map(row => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5"
                >
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <AppLink variant="cardTitle" href={`/${locale}/viewings/${row.id}`}>
                        <span className="font-mono">{row.ref}</span>
                      </AppLink>
                      <StatusBadge status={viewingBadgeTone(row.status)}>
                        {viewLabels.actions[row.status]}
                      </StatusBadge>
                    </div>
                    {row.confirmedStartsAt && (
                      <p className="text-[12px] text-[var(--muted-foreground)]">
                        {formatCairoDate(row.confirmedStartsAt, locale)} · {viewLabels.timezone}
                      </p>
                    )}
                  </div>
                  <Link href={`/${locale}/viewings/${row.id}`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
                    {dict.search.viewDetails}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );

  /* Section 4: Favorites & Saved Searches */
  const favoritesContent = (
    <div className="grid gap-6">
      {/* Favorites */}
      <Card className="grid gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HeartIcon size={18} className="text-[var(--primary)]" />
            <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{dict.favorites.title}</h2>
          </div>
          <Link href={`/${locale}/favorites`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
            {authUi.favoritesManageAll}
          </Link>
        </div>

        {favoriteItems.length > 0 ? (
          <div className="grid gap-2.5">
            {favoriteItems.slice(0, 6).map(item => (
              <div
                key={item.propertyId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5"
              >
                <div className="grid gap-0.5">
                  <AppLink variant="cardTitle" href={`/${locale}/property/${encodeURIComponent(item.ref)}`}>
                    {item.title}
                  </AppLink>
                  <span className="font-mono text-[12px] text-[var(--muted-foreground)]">{item.ref}</span>
                </div>
                <Link
                  href={`/${locale}/property/${encodeURIComponent(item.ref)}`}
                  className={buttonClasses({variant: 'outline', size: 'sm'})}
                >
                  {dict.search.viewDetails}
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] bg-[var(--background)]/60 px-6 py-8 text-center">
            <p className="text-[14px] font-medium text-[var(--foreground)]">{dict.favorites.empty}</p>
            <p className="max-w-md text-[13px] text-[var(--muted-foreground)]">{authUi.favoritesEmptyDesc}</p>
            <Link href={`/${locale}/search`} className={buttonClasses({variant: 'secondary', size: 'sm'})}>
              {authUi.viewingsBrowseCta}
            </Link>
          </div>
        )}
      </Card>

      {/* Saved Searches */}
      <Card className="grid gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SearchIcon size={18} className="text-[var(--primary)]" />
            <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{dict.savedSearches.title}</h2>
          </div>
          <Link href={`/${locale}/saved-searches`} className={buttonClasses({variant: 'outline', size: 'sm'})}>
            {authUi.searchesManageAll}
          </Link>
        </div>

        {savedSearchItems.length > 0 ? (
          <div className="grid gap-2.5">
            {savedSearchItems.slice(0, 6).map(search => {
              const filters = new URLSearchParams(
                Object.entries(search.filters).map(([k, v]) => [k, String(v)]),
              );
              return (
                <div
                  key={search.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5"
                >
                  <div className="grid gap-1">
                    <AppLink variant="cardTitle" href={`/${locale}/search?${filters}`}>
                      {search.name}
                    </AppLink>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted-foreground)]">
                      <StatusBadge status={search.active ? 'published' : 'sold'}>
                        {search.frequency === 'INSTANT' ? dict.savedSearches.instant : dict.savedSearches.daily}
                      </StatusBadge>
                    </div>
                  </div>
                  <Link
                    href={`/${locale}/search?${filters}`}
                    className={buttonClasses({variant: 'outline', size: 'sm'})}
                  >
                    {dict.search.navSearch}
                  </Link>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] bg-[var(--background)]/60 px-6 py-8 text-center">
            <p className="text-[14px] font-medium text-[var(--foreground)]">{dict.savedSearches.empty}</p>
            <p className="max-w-md text-[13px] text-[var(--muted-foreground)]">{authUi.searchesEmptyDesc}</p>
            <Link href={`/${locale}/search`} className={buttonClasses({variant: 'secondary', size: 'sm'})}>
              {dict.search.navSearch}
            </Link>
          </div>
        )}
      </Card>
    </div>
  );

  /* Section 5: Security & Sessions */
  const securityContent = (
    <div className="grid gap-6">
      <Card className="grid gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <div className="flex items-center gap-2">
              <LockIcon size={18} className="text-[var(--primary)]" />
              <h2 className="text-[18px] font-semibold text-[var(--foreground)]">{authUi.sessionsTitle}</h2>
            </div>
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
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--card)] text-[var(--primary)] shadow-[var(--shadow-subtle)]">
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
          <p className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] p-4 text-[13px] text-[var(--muted-foreground)]">
            {authUi.sessionsEmpty}
          </p>
        )}
      </Card>

      <Card className="grid gap-2 p-6">
        <div className="flex items-center gap-2 text-[var(--primary)]">
          <ShieldCheckIcon size={18} />
          <h2 className="text-[16px] font-semibold text-[var(--foreground)]">{authUi.securityPrivacyTitle}</h2>
        </div>
        <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">{authUi.privacyLawNote}</p>
      </Card>

      <Card className="grid gap-4 border-[var(--status-rejected-border)]/70 p-6">
        <div className="grid gap-1">
          <h2 className="text-[17px] font-semibold text-[var(--status-rejected-fg)]">{authUi.securityDangerTitle}</h2>
          <p className="text-[13px] text-[var(--muted-foreground)]">{authUi.securityDangerDesc}</p>
        </div>
        <AccountForm
          locale={locale}
          action="deleteAccount"
          label={authUi.deleteAccount}
          variant="destructive"
          size="md"
          bare
        >
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-[var(--foreground)]">
            <input type="checkbox" name="confirmDeletion" required className="h-4 w-4 accent-[#b91c1c]" />
            <span>{authUi.deleteAccountConfirm}</span>
          </label>
        </AccountForm>
      </Card>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <SiteWebHeader locale={locale} switchPath="/account" activeNav="account" viewer={user} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-8 sm:px-6 lg:px-10">
        <AccountDashboard
          locale={locale}
          user={user}
          initialSection={initialSection}
          counts={{
            listings: totalListingsCount,
            favorites: favoriteItems.length,
            viewings: totalViewingsCount,
            savedSearches: savedSearchItems.length,
          }}
          logoutControl={
            <AccountForm locale={locale} action="logout" label={copy.logout} variant="destructive" size="md" bare />
          }
          profileContent={profileContent}
          listingsContent={listingsContent}
          viewingsContent={viewingsContent}
          favoritesContent={favoritesContent}
          securityContent={securityContent}
        />
      </main>
    </div>
  );
}
