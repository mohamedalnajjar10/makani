import {cn} from '../lib/utils.mjs';

const BASE_LINK =
  'cursor-pointer transition-colors duration-150 [&_svg]:shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]';

const LINK_VARIANTS = {
  inline: {
    default:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] font-semibold text-[var(--primary)] underline decoration-[var(--primary)]/40 underline-offset-4 hover:text-[var(--primary-hover)] hover:decoration-[var(--primary)]',
    active:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] font-semibold text-[var(--primary-hover)] underline decoration-[var(--primary)] underline-offset-4',
  },
  subtle: {
    default:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] text-[14px] font-medium text-[var(--muted-foreground)] no-underline hover:text-[var(--primary)]',
    active:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] text-[14px] font-semibold text-[var(--primary)] no-underline',
  },
  nav: {
    default:
      'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-2 text-[14px] font-medium text-[var(--muted-foreground)] no-underline hover:bg-[var(--muted)] hover:text-[var(--foreground)]',
    active:
      'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] px-3 py-2 text-[14px] font-semibold text-[var(--primary)] no-underline ring-1 ring-inset ring-[var(--primary)]/20',
  },
  mobileNav: {
    default:
      'flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium text-[var(--foreground)] no-underline hover:bg-[var(--muted)]',
    active:
      'flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-3 py-2.5 text-[14px] font-semibold text-[var(--primary)] no-underline ring-1 ring-inset ring-[var(--primary)]/20',
  },
  footer: {
    default:
      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[14px] font-medium text-[var(--muted-foreground)] no-underline hover:text-[var(--primary)] hover:underline hover:underline-offset-4',
    active:
      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[14px] font-semibold text-[var(--primary)] underline decoration-[var(--primary)] underline-offset-4',
  },
  breadcrumb: {
    default:
      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] text-[13px] font-medium text-[var(--muted-foreground)] no-underline hover:text-[var(--primary)] hover:underline hover:underline-offset-4',
    active:
      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] text-[13px] font-semibold text-[var(--foreground)] no-underline',
  },
  cardTitle: {
    default:
      'rounded-[var(--radius-sm)] font-semibold text-[var(--foreground)] no-underline hover:text-[var(--primary)]',
    active:
      'rounded-[var(--radius-sm)] font-semibold text-[var(--primary)] no-underline',
  },
  cardSurface: {
    default:
      'no-underline transition-all duration-150 hover:border-[var(--primary)] hover:shadow-[var(--shadow-card)]',
    active:
      'border-[var(--primary)] no-underline shadow-[var(--shadow-card)]',
  },
  onDark: {
    default:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-0.5 text-[13px] font-semibold text-[var(--pine-100)] underline decoration-white/35 underline-offset-4 hover:bg-white/10 hover:text-white hover:decoration-white focus-visible:ring-white/80 focus-visible:ring-offset-[var(--pine-900)]',
    active:
      'inline-flex w-fit items-center gap-1.5 rounded-[var(--radius-sm)] bg-white/15 px-2 py-0.5 text-[13px] font-semibold text-white underline decoration-white underline-offset-4 focus-visible:ring-white/80 focus-visible:ring-offset-[var(--pine-900)]',
  },
  pill: {
    default:
      'inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-[12px] font-medium text-[var(--foreground)] no-underline hover:border-[var(--primary)] hover:bg-[var(--accent)]/50 hover:text-[var(--primary)]',
    active:
      'inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)] bg-[var(--accent)] px-3 py-1 text-[12px] font-semibold text-[var(--primary)] no-underline',
  },
};

/**
 * Shared class builder for Makani navigation, footer, breadcrumb, card, and inline links.
 * @param {{variant?: keyof typeof LINK_VARIANTS, active?: boolean, className?: string}} [options]
 */
export function linkClasses({variant = 'inline', active = false, className} = {}) {
  const styles = LINK_VARIANTS[variant];
  return cn(BASE_LINK, active ? styles.active : styles.default, className);
}

/**
 * Framework-agnostic unified Link primitive. Pass `LinkComponent={Link}` in Next.js apps
 * or omit it to render a standard `<a>` element.
 * @param {import('react').AnchorHTMLAttributes<HTMLAnchorElement> & {
 *   href: string,
 *   variant?: keyof typeof LINK_VARIANTS,
 *   active?: boolean,
 *   LinkComponent?: import('react').ElementType,
 * }} props
 */
export function UiLink({
  href,
  variant = 'inline',
  active = false,
  className,
  LinkComponent = 'a',
  ...props
}) {
  const Comp = LinkComponent;
  void Comp;
  return (
    <Comp
      href={href}
      data-slot="link"
      aria-current={active ? 'page' : undefined}
      className={linkClasses({variant, active, className})}
      {...props}
    />
  );
}
