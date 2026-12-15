import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getAdminFactorStatus, getMe} from '@makani/api-client';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {InputField} from '@makani/ui/components/form-fields';
import {ArrowLeftIcon, GlobeIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {MakaniLogo} from '@makani/ui/components/logo';
import {PasswordField} from '@makani/ui/components/password-field';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {buildAdminNavigation} from '../../../components/admin-nav-config.mjs';
import {AdminNavIcon, AdminNotice} from '../../../components/admin-ui.jsx';
import {signInStaff} from './actions.mjs';
import {staffOptions} from './session.mjs';
import {StaffSecondFactor} from './totp.jsx';

export const dynamic = 'force-dynamic';

const GROUP_TONES = {
  emerald: {
    iconBox: 'bg-[var(--emerald-50)] text-[var(--emerald-800)] ring-1 ring-[var(--emerald-200)]/70',
    accentDot: 'bg-[var(--primary)]',
  },
  amber: {
    iconBox: 'bg-[var(--gold-100)] text-[var(--gold-700)] ring-1 ring-[var(--gold-300)]/60',
    accentDot: 'bg-[var(--gold-700)]',
  },
  blue: {
    iconBox: 'bg-[var(--blue-50)] text-[var(--blue-800)] ring-1 ring-[var(--blue-200)]/70',
    accentDot: 'bg-[var(--blue-800)]',
  },
  teal: {
    iconBox: 'bg-[var(--pine-50)] text-[var(--pine-800)] ring-1 ring-[var(--pine-200)]/80',
    accentDot: 'bg-[var(--pine-600)]',
  },
};

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{error?: string}>}} props */
export default async function CommerceHome({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const labels = copy[locale];
  const common = messages[locale].identity;
  const authUi = messages[locale].authUi;
  const adminUi = messages[locale].adminUi;
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  const options = await staffOptions();
  const profile = options.headers.has('authorization') ? await getMe(options).catch(() => null) : null;
  const factor = profile?.status === 200 ? await getAdminFactorStatus(options).catch(() => null) : null;
  const permitted = factor?.status === 200 && (!factor.data.required || Boolean(factor.data.verifiedUntil));

  const {error} = await searchParams;
  const errorKey = typeof error === 'string' ? error : '';
  const loginErrors = /** @type {Record<string, string>} */ (labels.loginErrors ?? {});
  const errorMessage = errorKey ? (loginErrors[errorKey] || labels.error) : '';

  if (profile?.status !== 200) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-4 py-10">
        <div className="mb-5 flex w-full max-w-md items-center justify-end">
          <Link
            href={`/${otherLocale}/commerce`}
            className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
          >
            <GlobeIcon size={15} className="text-[var(--primary)]" />
            <span className="font-mono text-[12px] font-semibold">{messages[locale].nav.switchLocale}</span>
          </Link>
        </div>

        <Card className="w-full max-w-md overflow-hidden p-0 shadow-[var(--shadow-card)]">
          <div className="h-1.5 w-full bg-gradient-to-r from-[var(--pine-900)] via-[var(--primary)] to-[var(--pine-600)]" />
          <div className="grid gap-6 p-6 sm:p-8">
            <div className="grid gap-3 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--pine-50)] ring-1 ring-[var(--pine-200)]">
                <MakaniLogo size={38} />
              </div>
              <div className="grid gap-1">
                <h1 className="text-[24px] font-bold leading-tight text-[var(--foreground)]">
                  {messages[locale].admin}
                </h1>
                <p className="text-[13.5px] text-[var(--muted-foreground)]">{adminUi.signInSubtitle}</p>
              </div>
            </div>

            {errorMessage && <AdminNotice tone="error">{errorMessage}</AdminNotice>}

            <form action={signInStaff.bind(null, locale)} className="grid gap-4">
              <InputField
                name="email"
                type="email"
                label={common.email}
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                dir="ltr"
              />
              <PasswordField
                name="password"
                label={common.password}
                required
                autoComplete="current-password"
                labels={{showPassword: authUi.showPassword, hidePassword: authUi.hidePassword}}
              />
              <SubmitButton variant="primary" size="lg" className="mt-1 w-full">
                {common.login}
              </SubmitButton>
            </form>

            <div className="flex items-center justify-center gap-2 border-t border-[var(--border)] pt-4 text-[12px] text-[var(--muted-foreground)]">
              <ShieldCheckIcon size={15} className="text-[var(--primary)]" />
              <span>{adminUi.securityBadge}</span>
            </div>
          </div>
        </Card>
      </main>
    );
  }

  const nav = buildAdminNavigation({locale, role: profile.data.role, permitted});

  return (
    <div className="grid gap-8">
      {errorMessage && <AdminNotice tone="error">{errorMessage}</AdminNotice>}

      {factor?.status === 200 && factor.data.required && !factor.data.verifiedUntil && (
        <StaffSecondFactor locale={locale} enrolled={factor.data.enrolled} />
      )}

      {/* Header Welcome Banner */}
      <section className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--pine-800)] bg-gradient-to-l from-[var(--pine-900)] via-[var(--pine-900)] to-[var(--pine-800)] p-6 text-white shadow-[var(--shadow-card)] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-16 -top-16 h-52 w-52 rounded-full bg-[var(--pine-600)]/20 blur-2xl"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid gap-1.5">
            <div className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-[var(--pine-100)]">
              <ShieldCheckIcon size={14} className="text-[var(--gold-300)]" />
              <span>{profile.data.fullName || messages[locale].admin}</span>
            </div>
            <h1 className="text-[24px] font-bold leading-snug text-white sm:text-[28px]">
              {adminUi.welcomeHeading}
            </h1>
            <p className="max-w-2xl text-[14px] leading-relaxed text-[var(--pine-100)]/90">
              {adminUi.welcomeSubtitle}
            </p>
          </div>

          {nav.quickActions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              {nav.quickActions.map((action, index) => (
                <Link
                  key={action.id}
                  href={action.href}
                  className={buttonClasses({
                    variant: index === 0 ? 'inverse' : 'ghost',
                    size: 'md',
                    className:
                      index === 0
                        ? 'no-underline shadow-sm'
                        : 'border border-white/25 bg-white/10 text-white no-underline hover:bg-white/20 hover:text-white',
                  })}
                >
                  <AdminNavIcon name={action.icon} size={17} />
                  <span>{action.label}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Categorized Action Cards Grid */}
      {nav.groups.map(group => {
        const tone = GROUP_TONES[group.tone] || GROUP_TONES.emerald;
        return (
          <section key={group.id} aria-labelledby={`admin-group-${group.id}`} className="grid gap-4">
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className={`h-5 w-1.5 rounded-full ${tone.accentDot}`} />
              <h2
                id={`admin-group-${group.id}`}
                className="text-[17px] font-bold text-[var(--foreground)]"
              >
                {group.title}
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {group.items.map(item => {
                const titleId = `admin-card-title-${item.id}`;
                return (
                  <article
                    key={item.id}
                    className="group relative flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-subtle)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/45 hover:shadow-[var(--shadow-card)] focus-within:ring-2 focus-within:ring-[var(--ring)]/30"
                  >
                    <div className="flex items-start gap-3.5">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-lg)] transition-transform duration-200 group-hover:scale-105 ${tone.iconBox}`}
                      >
                        <AdminNavIcon name={item.icon} size={20} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3
                          id={titleId}
                          className="text-[16px] font-bold leading-snug text-[var(--foreground)] transition-colors group-hover:text-[var(--primary)]"
                        >
                          {item.label}
                        </h3>
                        <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end border-t border-[var(--border)]/60 pt-3">
                      <Link
                        href={item.href}
                        aria-describedby={titleId}
                        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        <span>{adminUi.openSection}</span>
                        <ArrowLeftIcon
                          size={15}
                          className="transition-transform duration-200 group-hover:-translate-x-1 ltr:rotate-180 ltr:group-hover:translate-x-1"
                        />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
