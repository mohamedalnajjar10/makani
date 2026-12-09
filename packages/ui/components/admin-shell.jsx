import {MakaniLogo} from './logo.jsx';
import {GlobeIcon, ShieldCheckIcon} from './icons.jsx';
import {buttonClasses} from './button.jsx';

/**
 * Figma `AdminShell` (`Section 08` — Dark Pine 900 sidebar `252px` + `#115E59` active pill + `#F7F7F3` workspace).
 * @param {{
 *   brandTitle: string,
 *   brandSubtitle: string,
 *   brandHref: string,
 *   navItems: Array<{label: string, href: string, active?: boolean, badge?: string}>,
 *   switchLocaleHref: string,
 *   switchLocaleLabel: string,
 *   securityBadge: string,
 *   statusBadge?: string,
 *   LinkComponent?: import('react').ElementType,
 *   children: import('react').ReactNode,
 * }} props
 */
export function AdminShell(props) {
  const {
    brandTitle,
    brandSubtitle,
    brandHref,
    navItems,
    switchLocaleHref,
    switchLocaleLabel,
    securityBadge,
    statusBadge,
    LinkComponent = 'a',
    children,
  } = props;
  const NavLink = LinkComponent;
  void NavLink;
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] lg:flex">
      <aside className="flex w-full shrink-0 flex-col justify-between bg-[var(--pine-900)] text-white lg:w-[256px] lg:min-h-screen">
        <div className="p-5">
          <NavLink href={brandHref} className="flex items-center gap-3 text-white no-underline">
            <MakaniLogo size={38} />
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold leading-tight text-white">{brandTitle}</div>
              <div className="truncate text-[12px] text-[var(--pine-200)]">{brandSubtitle}</div>
            </div>
          </NavLink>

          <nav aria-label={brandTitle} className="mt-6 grid gap-1.5">
            {navItems.map(item => (
              <NavLink
                key={item.href + item.label}
                href={item.href}
                className={
                  item.active
                    ? 'flex items-center justify-between rounded-[var(--radius-md)] bg-[var(--pine-800)] px-3.5 py-2.5 text-[14px] font-semibold text-white no-underline shadow-sm'
                    : 'flex items-center justify-between rounded-[var(--radius-md)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--pine-100)]/85 transition-colors hover:bg-white/10 hover:text-white no-underline'
                }
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--gold-300)]">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="border-t border-white/10 p-5">
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--pine-950)]/60 px-3 py-2.5 text-[12px] text-[var(--pine-100)]">
            <ShieldCheckIcon size={16} className="text-[var(--gold-300)]" />
            <span>{securityBadge}</span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--card)] px-4 sm:px-8">
          <div className="flex items-center gap-2.5 text-[13px] font-medium text-[var(--muted-foreground)]">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--whatsapp)]" aria-hidden="true" />
            <span>{statusBadge || brandSubtitle}</span>
          </div>
          <NavLink
            href={switchLocaleHref}
            className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
          >
            <GlobeIcon size={15} className="text-[var(--primary)]" />
            <span className="font-mono text-[12px] font-semibold">{switchLocaleLabel}</span>
          </NavLink>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
