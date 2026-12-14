import {MakaniLogo} from './logo.jsx';
import {GlobeIcon} from './icons.jsx';
import {buttonClasses} from './button.jsx';

/**
 * Figma `WebHeader` (`72px` height, `--card` surface, `1px solid --border`, logical RTL/LTR alignment).
 * Framework-agnostic: caller passes `LinkComponent` (Next.js `Link`) or renders standard anchors.
 * @param {{
 *   brandName: string,
 *   brandHref: string,
 *   locale: 'ar' | 'en',
 *   switchLocaleHref: string,
 *   switchLocaleLabel: string,
 *   navItems: Array<{label: string, href: string, active?: boolean, badge?: string}>,
 *   accountHref: string,
 *   accountLabel: string,
 *   ctaHref?: string,
 *   ctaLabel?: string,
 *   LinkComponent?: import('react').ElementType,
 * }} props
 */
export function WebHeader(props) {
  const {
    brandName,
    brandHref,
    switchLocaleHref,
    switchLocaleLabel,
    navItems,
    accountHref,
    accountLabel,
    ctaHref,
    ctaLabel,
    LinkComponent = 'a',
  } = props;
  const NavLink = LinkComponent;
  void NavLink;
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <NavLink href={brandHref} className="flex items-center gap-3 text-[var(--foreground)] no-underline">
          <MakaniLogo size={36} />
          <span className="text-[20px] font-bold tracking-tight text-[var(--foreground)]">{brandName}</span>
        </NavLink>

        <nav aria-label={brandName} className="hidden items-center gap-1 md:flex">
          {navItems.map(item => (
            <NavLink
              key={item.href + item.label}
              href={item.href}
              className={
                item.active
                  ? 'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] px-3 py-2 text-[14px] font-semibold text-[var(--primary)] no-underline'
                  : 'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-2 text-[14px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)] no-underline'
              }
            >
              <span>{item.label}</span>
              {item.badge && (
                <span className="rounded-full bg-[var(--muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <NavLink
            href={switchLocaleHref}
            className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
          >
            <GlobeIcon size={16} className="text-[var(--primary)]" />
            <span className="font-mono text-[12px] font-semibold">{switchLocaleLabel}</span>
          </NavLink>

          <NavLink
            href={accountHref}
            className={buttonClasses({variant: 'secondary', size: 'md', className: 'no-underline'})}
          >
            {accountLabel}
          </NavLink>

          {ctaHref && ctaLabel && (
            <NavLink
              href={ctaHref}
              className={buttonClasses({variant: 'primary', size: 'md', className: 'hidden sm:inline-flex no-underline'})}
            >
              {ctaLabel}
            </NavLink>
          )}

          {navItems.length > 0 && (
            <details className="relative md:hidden">
              <summary
                aria-label={props.locale === 'ar' ? 'القائمة' : 'Menu'}
                className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--muted)]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </svg>
              </summary>
              <nav
                aria-label={brandName}
                className="absolute end-0 top-11 z-40 grid min-w-[200px] gap-1 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-2 shadow-[var(--shadow-floating)]"
              >
                {navItems.map(item => (
                  <NavLink
                    key={`mobile-${item.href}-${item.label}`}
                    href={item.href}
                    className={
                      item.active
                        ? 'flex items-center justify-between rounded-[var(--radius-md)] bg-[var(--accent)] px-3 py-2 text-[14px] font-semibold text-[var(--primary)] no-underline'
                        : 'flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-[14px] font-medium text-[var(--foreground)] hover:bg-[var(--muted)] no-underline'
                    }
                  >
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="rounded-full bg-[var(--muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                ))}
                {ctaHref && ctaLabel && (
                  <NavLink
                    href={ctaHref}
                    className={buttonClasses({variant: 'primary', size: 'sm', className: 'mt-1 w-full justify-center no-underline sm:hidden'})}
                  >
                    {ctaLabel}
                  </NavLink>
                )}
              </nav>
            </details>
          )}
        </div>
      </div>
    </header>
  );
}
