'use client';

import {useId, useState} from 'react';
import {cn} from '../lib/utils.mjs';
import {inputBaseClasses, labelBaseClasses} from './form-fields.jsx';
import {CheckIcon, EyeIcon, EyeOffIcon, XIcon} from './icons.jsx';

/**
 * @typedef {{
 *   length: number,
 *   minLength: boolean,
 *   maxLength: boolean,
 *   hasLetter: boolean,
 *   hasNumber: boolean,
 *   hasUpperOrSymbol: boolean,
 *   isValid: boolean,
 *   score: number,
 *   level: 'empty' | 'weak' | 'fair' | 'good' | 'strong',
 * }} PasswordEvaluation
 */

/**
 * Default evaluator mirroring `@makani/validation` (`min(12).max(128)`).
 * Callers can also pass `evaluatePassword` from `@makani/validation` directly.
 * @param {string} value
 * @returns {PasswordEvaluation}
 */
function defaultEvaluate(value) {
  const text = typeof value === 'string' ? value : '';
  const length = text.length;
  const minLength = length >= 12;
  const maxLength = length > 0 && length <= 128;
  const hasLetter = /[A-Za-z\u0600-\u06FF]/.test(text);
  const hasNumber = /\d/.test(text);
  const hasUpperOrSymbol = /[A-Z]/.test(text) || /[^A-Za-z0-9\u0600-\u06FF\s]/.test(text);
  const isValid = minLength && maxLength;
  let score = 0;
  if (length > 0) {
    if (minLength) score += 1;
    if (minLength && length >= 16) score += 1;
    if (hasLetter && hasNumber) score += 1;
    if (hasUpperOrSymbol) score += 1;
    if (!minLength) score = Math.min(score, 1);
    if (!maxLength) score = 0;
  }
  const level = length === 0
    ? 'empty'
    : !isValid || score <= 1
      ? 'weak'
      : score === 2
        ? 'fair'
        : score === 3
          ? 'good'
          : 'strong';
  return {length, minLength, maxLength, hasLetter, hasNumber, hasUpperOrSymbol, isValid, score, level};
}

const STRENGTH_BAR_COLORS = {
  empty: 'bg-[var(--border)]',
  weak: 'bg-[#dc2626]',
  fair: 'bg-[#d97706]',
  good: 'bg-[#0d9488]',
  strong: 'bg-[#16a34a]',
};

const STRENGTH_TEXT_COLORS = {
  empty: 'text-[var(--muted-foreground)]',
  weak: 'text-[#b91c1c]',
  fair: 'text-[#b45309]',
  good: 'text-[#0f766e]',
  strong: 'text-[#15803d]',
};

/**
 * Interactive password input with show/hide eye toggle and optional live validation checklist
 * & strength meter synced 100% with Makani's backend rules (`min(12).max(128)`).
 * @param {Omit<import('react').ComponentProps<'input'>, 'type'> & {
 *   label: string,
 *   hint?: string,
 *   error?: string,
 *   wrapperClassName?: string,
 *   showValidation?: boolean,
 *   evaluate?: (value: string) => PasswordEvaluation,
 *   labels?: {
 *     showPassword?: string,
 *     hidePassword?: string,
 *     strengthLabel?: string,
 *     strengthWeak?: string,
 *     strengthFair?: string,
 *     strengthGood?: string,
 *     strengthStrong?: string,
 *     requiredHeading?: string,
 *     tipsHeading?: string,
 *     ruleMinLength?: string,
 *     ruleMaxLength?: string,
 *     ruleLetter?: string,
 *     ruleNumber?: string,
 *     ruleUpperOrSymbol?: string,
 *     fieldValid?: string,
 *     fieldInvalid?: string,
 *   },
 * }} props
 */
export function PasswordField({
  label,
  hint,
  error,
  className,
  wrapperClassName,
  showValidation = false,
  evaluate = defaultEvaluate,
  labels = {},
  onChange,
  value: controlledValue,
  defaultValue,
  id: explicitId,
  ...props
}) {
  const generatedId = useId();
  const inputId = explicitId || generatedId;
  const rulesId = `${inputId}-rules`;

  const [visible, setVisible] = useState(false);
  const [internalValue, setInternalValue] = useState(typeof defaultValue === 'string' ? defaultValue : '');
  const isControlled = controlledValue !== undefined || showValidation;
  const currentValue = typeof controlledValue === 'string' ? controlledValue : internalValue;
  const hasTyped = currentValue.length > 0;
  const evaluation = showValidation ? evaluate(currentValue) : null;

  /** @param {import('react').ChangeEvent<HTMLInputElement>} event */
  function handleChange(event) {
    if (controlledValue === undefined && showValidation) {
      setInternalValue(event.target.value);
    }
    onChange?.(event);
  }

  const strengthText = !evaluation || evaluation.level === 'empty'
    ? ''
    : evaluation.level === 'weak'
      ? (labels.strengthWeak || 'Weak')
      : evaluation.level === 'fair'
        ? (labels.strengthFair || 'Fair')
        : evaluation.level === 'good'
          ? (labels.strengthGood || 'Good')
          : (labels.strengthStrong || 'Strong');

  const activeSegments = !evaluation || evaluation.level === 'empty'
    ? 0
    : evaluation.level === 'weak'
      ? 1
      : evaluation.level === 'fair'
        ? 2
        : evaluation.level === 'good'
          ? 3
          : 4;

  const requiredRules = evaluation
    ? [
        {
          key: 'minLength',
          passed: evaluation.minLength,
          text: `${labels.ruleMinLength || 'At least 12 characters'} (${Math.min(evaluation.length, 12)}/12)`,
        },
        {
          key: 'maxLength',
          passed: evaluation.maxLength,
          text: labels.ruleMaxLength || 'At most 128 characters',
        },
      ]
    : [];

  const tipRules = evaluation
    ? [
        {key: 'letter', passed: evaluation.hasLetter, text: labels.ruleLetter || 'Includes letters'},
        {key: 'number', passed: evaluation.hasNumber, text: labels.ruleNumber || 'Includes a number'},
        {
          key: 'upperOrSymbol',
          passed: evaluation.hasUpperOrSymbol,
          text: labels.ruleUpperOrSymbol || 'Includes uppercase or symbol',
        },
      ]
    : [];

  return (
    <div className={cn('grid gap-2', wrapperClassName)}>
      <label htmlFor={inputId} className={labelBaseClasses}>
        {label}
      </label>

      <div className="relative">
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          dir="ltr"
          {...(isControlled ? {value: currentValue} : {defaultValue})}
          onChange={handleChange}
          aria-describedby={showValidation ? rulesId : undefined}
          aria-invalid={Boolean(error || (showValidation && hasTyped && evaluation && !evaluation.isValid)) || undefined}
          className={cn(
            inputBaseClasses,
            showValidation ? 'pe-20' : 'pe-11',
            error && 'border-[var(--status-rejected-border)] focus:border-[var(--status-rejected-fg)] focus:ring-[var(--status-rejected-fg)]/20',
            !error && showValidation && hasTyped && evaluation?.isValid &&
              'border-[#16a34a] focus:border-[#15803d] focus:ring-[#16a34a]/20',
            !error && showValidation && hasTyped && evaluation && !evaluation.isValid &&
              'border-[#dc2626] focus:border-[#b91c1c] focus:ring-[#dc2626]/20',
            className,
          )}
          {...props}
        />

        <div className="absolute inset-y-0 end-2 flex items-center gap-1">
          {showValidation && hasTyped && evaluation && (
            <span
              data-testid="password-field-status"
              data-valid={evaluation.isValid ? 'true' : 'false'}
              title={evaluation.isValid ? (labels.fieldValid || 'Valid password') : (labels.fieldInvalid || 'Password does not meet requirements')}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full transition-colors',
                evaluation.isValid
                  ? 'bg-[#dcfce7] text-[#15803d]'
                  : 'bg-[#fee2e2] text-[#b91c1c]',
              )}
            >
              {evaluation.isValid ? <CheckIcon size={14} /> : <XIcon size={14} />}
            </span>
          )}

          <button
            type="button"
            onClick={() => setVisible(v => !v)}
            aria-label={visible ? (labels.hidePassword || 'Hide password') : (labels.showPassword || 'Show password')}
            aria-pressed={visible}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {visible ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
          </button>
        </div>
      </div>

      {hint && !error && !showValidation && (
        <span className="text-[12px] leading-[1.4] text-[var(--muted-foreground)]">{hint}</span>
      )}

      {error && (
        <span role="alert" className="text-[12px] font-medium leading-[1.4] text-[var(--status-rejected-fg)]">
          {error}
        </span>
      )}

      {showValidation && evaluation && (
        <div
          id={rulesId}
          data-testid="password-validation"
          className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)]/75 p-3.5"
        >
          {/* Password Strength Meter */}
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-[var(--muted-foreground)]">
                {labels.strengthLabel || 'Password strength'}
              </span>
              {strengthText && (
                <span
                  data-testid="password-strength-label"
                  className={cn('font-semibold', STRENGTH_TEXT_COLORS[evaluation.level])}
                >
                  {strengthText}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map(segment => (
                <span
                  key={segment}
                  className={cn(
                    'h-1.5 rounded-full transition-colors duration-200',
                    segment <= activeSegments
                      ? STRENGTH_BAR_COLORS[evaluation.level]
                      : 'bg-[var(--border)]',
                  )}
                />
              ))}
            </div>
          </div>

          {/* Required Backend Rules */}
          <div className="grid gap-1.5">
            {labels.requiredHeading && (
              <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
                {labels.requiredHeading}
              </div>
            )}
            <ul className="grid gap-1.5 text-[12px]" aria-live="polite">
              {requiredRules.map(rule => {
                const status = !hasTyped ? 'idle' : rule.passed ? 'pass' : 'fail';
                return (
                  <li
                    key={rule.key}
                    data-rule={rule.key}
                    data-status={status}
                    className={cn(
                      'flex items-center gap-2 transition-colors',
                      status === 'pass'
                        ? 'font-medium text-[#15803d]'
                        : status === 'fail'
                          ? 'font-medium text-[#b91c1c]'
                          : 'text-[var(--muted-foreground)]',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                        status === 'pass'
                          ? 'bg-[#dcfce7] text-[#15803d]'
                          : status === 'fail'
                            ? 'bg-[#fee2e2] text-[#b91c1c]'
                            : 'border border-[var(--border)] bg-[var(--card)]',
                      )}
                    >
                      {status === 'pass' ? (
                        <CheckIcon size={11} />
                      ) : status === 'fail' ? (
                        <XIcon size={11} />
                      ) : null}
                    </span>
                    <span>{rule.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Live Strength Criteria */}
          <div className="grid gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
            {labels.tipsHeading && (
              <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
                {labels.tipsHeading}
              </div>
            )}
            <ul className="grid gap-1 text-[12px] sm:grid-cols-2">
              {tipRules.map(rule => {
                const status = !hasTyped ? 'idle' : rule.passed ? 'pass' : 'fail';
                return (
                  <li
                    key={rule.key}
                    data-rule={rule.key}
                    data-status={status}
                    className={cn(
                      'flex items-center gap-1.5 transition-colors',
                      status === 'pass'
                        ? 'font-medium text-[#15803d]'
                        : status === 'fail'
                          ? 'text-[#b91c1c]'
                          : 'text-[var(--muted-foreground)]',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                        status === 'pass'
                          ? 'bg-[#dcfce7] text-[#15803d]'
                          : status === 'fail'
                            ? 'bg-[#fee2e2] text-[#b91c1c]'
                            : 'border border-[var(--border)] bg-[var(--card)]',
                      )}
                    >
                      {status === 'pass' ? (
                        <CheckIcon size={11} />
                      ) : status === 'fail' ? (
                        <XIcon size={11} />
                      ) : null}
                    </span>
                    <span>{rule.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
