import {MakaniLogo} from './logo.jsx';
import {GlobeIcon} from './icons.jsx';
import {buttonClasses} from './button.jsx';
import {linkClasses} from './link.jsx';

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
 *   accountActive?: boolean,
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
    accountActive = false,
    ctaHref,
    ctaLabel,
    LinkComponent = 'a',
  } = props;
  const NavLink = LinkComponent;
  void NavLink;
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <NavLink
          href={brandHref}
          className="inline-flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] text-[var(--foreground)] no-underline transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
        >
          <MakaniLogo size={36} />
          <span className="text-[20px] font-bold tracking-tight text-[var(--foreground)]">{brandName}</span>
        </NavLink>

        <nav aria-label={brandName} className="hidden items-center gap-1 md:flex">
          {navItems.map(item => (
            <NavLink
              key={item.href + item.label}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={linkClasses({variant: 'nav', active: Boolean(item.active)})}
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
            className={buttonClasses({variant: 'outline', size: 'sm'})}
          >
            <GlobeIcon size={16} className="text-[var(--primary)]" />
            <span className="font-mono text-[12px] font-semibold">{switchLocaleLabel}</span>
          </NavLink>

          <NavLink
            href={accountHref}
            aria-current={accountActive ? 'page' : undefined}
            className={buttonClasses({
              variant: 'secondary',
              size: 'md',
              className: accountActive ? 'ring-1 ring-[var(--primary)]/35' : undefined,
            })}
          >
            {accountLabel}
          </NavLink>

          {ctaHref && ctaLabel && (
            <NavLink
              href={ctaHref}
              className={buttonClasses({variant: 'primary', size: 'md', className: 'hidden sm:inline-flex'})}
            >
              {ctaLabel}
            </NavLink>
          )}

          {navItems.length > 0 && (
            <details className="relative md:hidden">
              <summary
                aria-label={props.locale === 'ar' ? 'القائمة' : 'Menu'}
                className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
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
                    aria-current={item.active ? 'page' : undefined}
                    className={linkClasses({variant: 'mobileNav', active: Boolean(item.active)})}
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
                    className={buttonClasses({variant: 'primary', size: 'sm', className: 'mt-1 w-full justify-center sm:hidden'})}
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
