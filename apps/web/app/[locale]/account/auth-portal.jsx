'use client';

import {useState} from 'react';
import messages from '@makani/i18n/messages.json';
import {evaluatePassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH} from '@makani/validation';
import {Button} from '@makani/ui/components/button';
import {InputField} from '@makani/ui/components/form-fields';
import {PasswordField} from '@makani/ui/components/password-field';
import {AccountForm} from './form.jsx';
import {OAuthButtons} from './oauth-buttons.jsx';

/**
 * Modern tabbed Login & Register portal with prominent Google OAuth,
 * refined email divider, and live backend-synced password validation.
 * @param {{
 *   locale: 'ar' | 'en',
 *   googleClientId?: string,
 *   returnUrl?: string | null,
 *   hasRefreshCookie?: boolean,
 *   registerKey: string,
 *   initialTab?: 'login' | 'register',
 * }} props
 */
export function AuthPortal({
  locale,
  googleClientId,
  returnUrl = null,
  hasRefreshCookie = false,
  registerKey,
  initialTab = 'login',
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;

  const passwordLabels = {
    showPassword: authUi.showPassword,
    hidePassword: authUi.hidePassword,
    strengthLabel: authUi.passwordStrengthLabel,
    strengthWeak: authUi.passwordStrengthWeak,
    strengthFair: authUi.passwordStrengthFair,
    strengthGood: authUi.passwordStrengthGood,
    strengthStrong: authUi.passwordStrengthStrong,
    requiredHeading: authUi.passwordRequiredHeading,
    tipsHeading: authUi.passwordTipsHeading,
    ruleMinLength: authUi.passwordRuleMinLength,
    ruleMaxLength: authUi.passwordRuleMaxLength,
    ruleLetter: authUi.passwordRuleLetter,
    ruleNumber: authUi.passwordRuleNumber,
    ruleUpperOrSymbol: authUi.passwordRuleUpperOrSymbol,
    fieldValid: authUi.passwordFieldValid,
    fieldInvalid: authUi.passwordFieldInvalid,
  };

  return (
    <div className="grid gap-5">
      {hasRefreshCookie && (
        <AccountForm locale={locale} action="refresh" label={copy.refresh} variant="secondary" size="md" />
      )}

      <section className="grid gap-6 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)] sm:p-8">
        {/* Segmented Tab Switcher */}
        <div
          role="tablist"
          aria-label={copy.account}
          className="grid grid-cols-2 gap-1 rounded-[var(--radius-lg)] bg-[var(--muted)] p-1"
        >
          <button
            type="button"
            role="tab"
            id="auth-tab-login"
            aria-selected={activeTab === 'login'}
            aria-controls="auth-panel-login"
            onClick={() => setActiveTab('login')}
            className={`cursor-pointer rounded-[var(--radius-md)] px-4 py-2.5 text-[14px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              activeTab === 'login'
                ? 'bg-[var(--card)] font-semibold text-[var(--primary)] shadow-[var(--shadow-subtle)]'
                : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {authUi.tabLogin}
          </button>
          <button
            type="button"
            role="tab"
            id="auth-tab-register"
            aria-selected={activeTab === 'register'}
            aria-controls="auth-panel-register"
            onClick={() => setActiveTab('register')}
            className={`cursor-pointer rounded-[var(--radius-md)] px-4 py-2.5 text-[14px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              activeTab === 'register'
                ? 'bg-[var(--card)] font-semibold text-[var(--primary)] shadow-[var(--shadow-subtle)]'
                : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {authUi.tabRegister}
          </button>
        </div>

        {/* Heading for active mode */}
        <div className="grid gap-1">
          <h2 className="text-[22px] font-bold leading-snug text-[var(--foreground)]">
            {activeTab === 'login' ? authUi.loginCardTitle : authUi.registerCardTitle}
          </h2>
          <p className="text-[14px] leading-relaxed text-[var(--muted-foreground)]">
            {activeTab === 'login' ? authUi.loginCardSubtitle : authUi.registerCardSubtitle}
          </p>
        </div>

        {/* Prominent Google OAuth */}
        <OAuthButtons locale={locale} googleClientId={googleClientId} returnUrl={returnUrl} />

        {/* Refined Divider */}
        <div className="relative flex items-center gap-3">
          <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
          <span className="text-[12px] font-medium text-[var(--muted-foreground)]">
            {authUi.orWithEmail}
          </span>
          <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
        </div>

        {/* Login Panel */}
        {activeTab === 'login' ? (
          <div
            role="tabpanel"
            id="auth-panel-login"
            aria-labelledby="auth-tab-login"
            className="grid gap-4"
          >
            <AccountForm
              locale={locale}
              action="login"
              label={copy.login}
              variant="primary"
              size="lg"
              fullWidth
              bare
              returnUrl={returnUrl}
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
              <PasswordField
                label={copy.password}
                name="password"
                required
                autoComplete="current-password"
                labels={passwordLabels}
              />
            </AccountForm>

            <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[var(--border)] pt-4 text-[13px] text-[var(--muted-foreground)]">
              <span>{authUi.noAccountPrompt}</span>
              <button
                type="button"
                onClick={() => setActiveTab('register')}
                className="cursor-pointer rounded-[var(--radius-sm)] font-semibold text-[var(--primary)] underline decoration-[var(--primary)]/40 underline-offset-4 transition-colors hover:text-[var(--primary-hover)] hover:decoration-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {authUi.tabRegister}
              </button>
            </div>
          </div>
        ) : (
          /* Register Panel with Live Password Validation */
          <div
            role="tabpanel"
            id="auth-panel-register"
            aria-labelledby="auth-tab-register"
            className="grid gap-4"
          >
            <AccountForm
              locale={locale}
              action="register"
              label={copy.register}
              variant="primary"
              size="lg"
              fullWidth
              bare
              successFooter={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveTab('login')}
                  className="w-fit"
                >
                  {authUi.goToLoginCta}
                </Button>
              }
            >
              <input type="hidden" name="key" value={registerKey} />
              <InputField
                label={copy.fullName}
                name="fullName"
                required
                minLength={2}
                maxLength={120}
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
              <PasswordField
                label={copy.password}
                name="password"
                required
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_LENGTH}
                autoComplete="new-password"
                showValidation
                evaluate={evaluatePassword}
                labels={passwordLabels}
              />
              <p className="text-[12px] leading-[1.5] text-[var(--muted-foreground)]">
                {authUi.privacyLawNote}
              </p>
            </AccountForm>

            <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[var(--border)] pt-4 text-[13px] text-[var(--muted-foreground)]">
              <span>{authUi.haveAccountPrompt}</span>
              <button
                type="button"
                onClick={() => setActiveTab('login')}
                className="cursor-pointer rounded-[var(--radius-sm)] font-semibold text-[var(--primary)] underline decoration-[var(--primary)]/40 underline-offset-4 transition-colors hover:text-[var(--primary-hover)] hover:decoration-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {authUi.tabLogin}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
