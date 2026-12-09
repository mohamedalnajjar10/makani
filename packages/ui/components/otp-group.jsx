'use client';

import {useId, useState} from 'react';
import {cn} from '../lib/utils.mjs';

const SLOTS = [0, 1, 2, 3, 4, 5];

/**
 * Figma `Makani/OtpGroup6` (`nodeId: 7:272`):
 * 6 visual `44×48px` monospace boxes (`dir="ltr"`) backed by a single real accessible `<input>`
 * so typing, paste, SMS autofill (`one-time-code`), and Playwright `.fill('123456')` all work seamlessly.
 * @param {{
 *   label: string,
 *   name?: string,
 *   hint?: string,
 *   deliveryNotice?: string,
 *   required?: boolean,
 * }} props
 */
export function OtpGroup6({label, name = 'code', hint, deliveryNotice, required = true}) {
  const inputId = useId();
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);

  const activeIndex = Math.min(value.length, SLOTS.length - 1);

  return (
    <div className="grid gap-2">
      {deliveryNotice && (
        <div className="rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2.5 text-[12px] font-medium leading-[1.5] text-[var(--status-published-fg)]">
          {deliveryNotice}
        </div>
      )}
      <label htmlFor={inputId} className="block text-[14px] font-medium leading-[1.4] text-[var(--foreground)]">
        {label}
      </label>
      <div dir="ltr" className="relative flex w-fit items-center gap-2">
        {SLOTS.map(slot => {
          const digit = value[slot] ?? '';
          const isActive = focused && slot === activeIndex;
          return (
            <div
              key={slot}
              aria-hidden="true"
              className={cn(
                'flex h-12 w-11 items-center justify-center rounded-[var(--radius-md)] border bg-[var(--card)] font-mono text-[18px] font-semibold text-[var(--foreground)] transition-all',
                isActive
                  ? 'border-2 border-[var(--ring)] ring-2 ring-[var(--ring)]/20'
                  : digit
                    ? 'border-[var(--primary)] bg-[var(--accent)]/50'
                    : 'border-[var(--input)]',
              )}
            >
              {digit || '•'}
            </div>
          );
        })}
        <input
          id={inputId}
          name={name}
          value={value}
          onChange={event =>
            setValue(
              event.target.value
                .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
                .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
                .replace(/\D/g, '')
                .slice(0, 6),
            )
          }
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          required={required}
          dir="ltr"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        />
      </div>
      {hint && <span className="text-[12px] leading-[1.4] text-[var(--muted-foreground)]">{hint}</span>}
    </div>
  );
}
