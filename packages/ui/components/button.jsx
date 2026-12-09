import {cn} from '../lib/utils.mjs';

const VARIANT_CLASSES = {
  primary: 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] shadow-[var(--shadow-subtle)]',
  secondary: 'bg-[var(--accent)] text-[var(--primary)] hover:bg-[#d8ebe8]',
  outline: 'border border-[var(--input)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--muted)]',
  whatsapp: 'bg-[var(--whatsapp)] text-[var(--primary-foreground)] hover:opacity-95 shadow-[var(--shadow-subtle)]',
  destructive: 'border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-fg)] hover:bg-[#fee2e2]',
  ghost: 'bg-transparent text-[var(--foreground)] hover:bg-[var(--muted)]',
};

const SIZE_CLASSES = {
  sm: 'h-9 rounded-[var(--radius-md)] px-3 text-[13px] font-semibold',
  md: 'h-10 rounded-[var(--radius-md)] px-4 text-[14px] font-semibold',
  lg: 'h-12 rounded-[var(--radius-md)] px-[22px] text-[14px] font-semibold',
};

/**
 * Shared class builder for Makani/Button (`nodeId: 7:229`) usable on both `<button>` and `<Link>`.
 * @param {{variant?: keyof typeof VARIANT_CLASSES, size?: keyof typeof SIZE_CLASSES, className?: string}} [options]
 */
export function buttonClasses({variant = 'primary', size = 'md', className} = {}) {
  return cn(
    'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2',
    'disabled:cursor-not-allowed disabled:opacity-60',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );
}

/**
 * @param {import('react').ComponentProps<'button'> & {
 *   variant?: keyof typeof VARIANT_CLASSES,
 *   size?: keyof typeof SIZE_CLASSES,
 * }} props
 */
export function Button({variant = 'primary', size = 'md', className, type = 'button', ...props}) {
  return (
    <button
      type={type}
      data-slot="button"
      className={buttonClasses({variant, size, className})}
      {...props}
    />
  );
}
