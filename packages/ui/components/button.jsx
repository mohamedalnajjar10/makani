import {cn} from '../lib/utils.mjs';

const VARIANT_CLASSES = {
  primary:
    'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-subtle)] hover:bg-[var(--primary-hover)] active:bg-[var(--pine-950)]',
  secondary:
    'border border-[var(--primary)]/15 bg-[var(--accent)] text-[var(--primary)] hover:bg-[#d8ebe8] active:bg-[#c7e3df]',
  outline:
    'border border-[var(--input)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--primary)]/45 hover:bg-[var(--muted)] active:bg-[var(--muted)]/85',
  ghost:
    'bg-transparent text-[var(--foreground)] hover:bg-[var(--muted)] hover:text-[var(--primary)] active:bg-[var(--accent)]/60',
  destructive:
    'border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-fg)] hover:bg-[#fee2e2] active:bg-[#fecaca]',
  whatsapp:
    'bg-[var(--whatsapp)] text-[var(--primary-foreground)] shadow-[var(--shadow-subtle)] hover:brightness-95 active:brightness-90',
  inverse:
    'border border-white/25 bg-white/10 text-white hover:bg-white/20 active:bg-white/25',
};

const SIZE_CLASSES = {
  sm: 'h-9 rounded-[var(--radius-md)] px-3.5 text-[13px] font-semibold',
  md: 'h-10 rounded-[var(--radius-md)] px-4 text-[14px] font-semibold',
  lg: 'h-12 rounded-[var(--radius-md)] px-[22px] text-[14px] font-semibold',
};

/**
 * Shared class builder for Makani/Button (`nodeId: 7:229`) usable on both `<button>` and `<Link>`.
 * @param {{variant?: keyof typeof VARIANT_CLASSES, size?: keyof typeof SIZE_CLASSES, className?: string}} [options]
 */
export function buttonClasses({variant = 'primary', size = 'md', className} = {}) {
  return cn(
    'inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap no-underline transition-all duration-150',
    'active:scale-[0.985] [&_svg]:shrink-0',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
    'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );
}

/**
 * Accessible inline spinner aligned automatically with RTL/LTR button labels.
 * @param {{className?: string}} [props]
 */
export function ButtonSpinner({className} = {}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={cn('h-4 w-4 animate-spin', className)}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.5"
        className="opacity-25"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="opacity-90"
      />
    </svg>
  );
}

/**
 * @param {import('react').ComponentProps<'button'> & {
 *   variant?: keyof typeof VARIANT_CLASSES,
 *   size?: keyof typeof SIZE_CLASSES,
 *   loading?: boolean,
 * }} props
 */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  type = 'button',
  children,
  ...props
}) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      type={type}
      data-slot="button"
      data-loading={loading ? 'true' : undefined}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={buttonClasses({variant, size, className})}
      {...props}
    >
      {loading && <ButtonSpinner />}
      {children}
    </button>
  );
}
