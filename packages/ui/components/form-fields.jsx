import {cn} from '../lib/utils.mjs';

export const inputBaseClasses = cn(
  'block h-11 w-full rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] px-3.5 text-[14px] text-[var(--foreground)]',
  'placeholder:text-[var(--text-muted)] transition-colors',
  'focus:border-[var(--ring)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20',
  'disabled:cursor-not-allowed disabled:bg-[var(--muted)] disabled:opacity-70',
);

export const labelBaseClasses = 'block text-[14px] font-medium leading-[1.4] text-[var(--foreground)]';

/**
 * Figma `Makani/InputField` (`nodeId: 7:263`).
 * @param {import('react').ComponentProps<'input'> & {label: string, hint?: string, error?: string, wrapperClassName?: string}} props
 */
export function InputField({label, hint, error, className, wrapperClassName, ...props}) {
  return (
    <label className={cn('grid gap-1.5', wrapperClassName)}>
      <span className={labelBaseClasses}>{label}</span>
      <input
        className={cn(
          inputBaseClasses,
          error && 'border-[var(--status-rejected-border)] focus:border-[var(--status-rejected-fg)] focus:ring-[var(--status-rejected-fg)]/20',
          className,
        )}
        {...props}
      />
      {hint && !error && <span className="text-[12px] leading-[1.4] text-[var(--muted-foreground)]">{hint}</span>}
      {error && <span role="alert" className="text-[12px] font-medium leading-[1.4] text-[var(--status-rejected-fg)]">{error}</span>}
    </label>
  );
}

/**
 * Styled Select matching `Makani/InputField` height (`44px`) and radius (`8px`).
 * @param {import('react').ComponentProps<'select'> & {label: string, hint?: string, wrapperClassName?: string}} props
 */
export function SelectField({label, hint, className, wrapperClassName, children, ...props}) {
  return (
    <label className={cn('grid gap-1.5', wrapperClassName)}>
      <span className={labelBaseClasses}>{label}</span>
      <select className={cn(inputBaseClasses, 'cursor-pointer', className)} {...props}>
        {children}
      </select>
      {hint && <span className="text-[12px] leading-[1.4] text-[var(--muted-foreground)]">{hint}</span>}
    </label>
  );
}

/**
 * Figma `Makani/PhoneEgyptInput` (`nodeId: 7:265`) — `44px`, `dir="ltr"`, fixed `74px` `+20` monospace badge.
 * Accepts full `+20...` E.164 values seamlessly for both user input and automated tests.
 * @param {import('react').ComponentProps<'input'> & {label: string, hint?: string, wrapperClassName?: string}} props
 */
export function PhoneEgyptInput({label, hint, className, wrapperClassName, ...props}) {
  return (
    <label className={cn('grid gap-1.5', wrapperClassName)}>
      <span className={labelBaseClasses}>{label}</span>
      <div
        dir="ltr"
        className="flex h-11 w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] transition-colors focus-within:border-[var(--ring)] focus-within:ring-2 focus-within:ring-[var(--ring)]/20"
      >
        <span
          aria-hidden="true"
          className="flex w-[74px] shrink-0 items-center justify-center border-e border-[var(--border)] bg-[var(--muted)] font-mono text-[13px] font-semibold text-[var(--foreground)]"
        >
          +20
        </span>
        <input
          type="tel"
          inputMode="tel"
          dir="ltr"
          autoComplete="tel"
          placeholder="010 1234 5678"
          className={cn(
            'min-w-0 flex-1 bg-transparent px-3.5 font-mono text-[14px] text-[var(--foreground)] outline-none placeholder:text-[var(--text-muted)]',
            className,
          )}
          {...props}
        />
      </div>
      {hint && <span className="text-[12px] leading-[1.4] text-[var(--muted-foreground)]">{hint}</span>}
    </label>
  );
}
