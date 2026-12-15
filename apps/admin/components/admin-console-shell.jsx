'use client';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {buttonClasses} from '@makani/ui/components/button';
import {
  ChevronLeftIcon,
  GlobeIcon,
  LayersIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  ShieldCheckIcon,
  XIcon,
} from '@makani/ui/components/icons';
import {MakaniLogo} from '@makani/ui/components/logo';
import {cn} from '@makani/ui/lib/utils';
import {AdminNavIcon} from './admin-ui.jsx';

/**
 * Computes active link match for sidebar items.
 * @param {string} pathname
 * @param {string} href
 * @param {boolean} [exact]
 */
function isHrefActive(pathname, href, exact = false) {
  if (!pathname) return false;
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Resolves initials from a staff user's full name.
 * @param {string} name
 */
function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`;
}

/**
 * Unified Admin Console Shell (RTL Sidebar + Mobile Drawer + Sticky Topbar).
 * Rendered by `apps/admin/app/[locale]/layout.jsx` ONLY for authenticated staff sessions.
 *
 * @param {{
 *   locale: 'ar' | 'en',
 *   brandTitle: string,
 *   brandSubtitle: string,
 *   securityBadge: string,
 *   dashboardLabel: string,
 *   overviewLabel: string,
 *   homeHref: string,
 *   overviewHref: string,
 *   groups: import('./admin-nav-config.mjs').AdminNavGroup[],
 *   profile: {fullName: string, role: string, roleLabel: string},
 *   logoutLabel: string,
 *   switchLocaleLabel: string,
 *   menuOpenLabel: string,
 *   menuCloseLabel: string,
 *   signOutAction: () => Promise<void>,
 *   children: import('react').ReactNode,
 * }} props
 */
export function AdminConsoleShell({
  locale,
  brandTitle,
  brandSubtitle,
  securityBadge,
  dashboardLabel,
  overviewLabel,
  homeHref,
  overviewHref,
  groups,
  profile,
  logoutLabel,
  switchLocaleLabel,
  menuOpenLabel,
  menuCloseLabel,
  signOutAction,
  children,
}) {
  const pathname = usePathname() || homeHref;
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close mobile drawer automatically on route navigation
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return undefined;
    /** @param {KeyboardEvent} event */
    function onKeyDown(event) {
      if (event.key === 'Escape') setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // Resolve current active group & item for Topbar breadcrumb
  /** @type {{groupTitle?: string, itemLabel: string}} */
  let activeMeta = {itemLabel: dashboardLabel};
  if (pathname === overviewHref) {
    activeMeta = {itemLabel: overviewLabel};
  } else {
    for (const group of groups) {
      const match = group.items.find(item => isHrefActive(pathname, item.href, false));
      if (match) {
        activeMeta = {groupTitle: group.title, itemLabel: match.label};
        break;
      }
    }
  }

  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const switchLocaleHref = /^\/(ar|en)(\/|$)/.test(pathname)
    ? pathname.replace(/^\/(ar|en)/, `/${otherLocale}`)
    : `/${otherLocale}/commerce`;

  const dashboardActive = isHrefActive(pathname, homeHref, true);
  const overviewActive = isHrefActive(pathname, overviewHref, true);

  /** @param {boolean} [isMobile] */
  function renderSidebarContent(isMobile = false) {
    return (
      <div className="flex h-full flex-col bg-[var(--pine-900)] text-white">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <Link
            href={homeHref}
            onClick={() => isMobile && setDrawerOpen(false)}
            className="flex min-w-0 items-center gap-3 text-white no-underline transition-opacity hover:opacity-90"
          >
            <MakaniLogo size={36} />
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold leading-tight text-white">{brandTitle}</div>
              <div className="truncate text-[12px] text-[var(--pine-200)]/90">{brandSubtitle}</div>
            </div>
          </Link>
          {isMobile && (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label={menuCloseLabel}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--pine-100)] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <XIcon size={18} />
            </button>
          )}
        </div>

        {/* Scrollable Navigation */}
        <nav aria-label={brandTitle} className="flex-1 overflow-y-auto px-3 py-4">
          {/* Primary Home & Overview links */}
          <div className="grid gap-1">
            <Link
              href={homeHref}
              onClick={() => isMobile && setDrawerOpen(false)}
              aria-current={dashboardActive ? 'page' : undefined}
              className={cn(
                'group relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] no-underline transition-all',
                dashboardActive
                  ? 'bg-[var(--pine-800)] font-semibold text-white shadow-sm ring-1 ring-white/15'
                  : 'font-medium text-[var(--pine-100)]/85 hover:bg-white/10 hover:text-white',
              )}
            >
              {dashboardActive && (
                <span aria-hidden="true" className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-[var(--gold-300)]" />
              )}
              <LayoutDashboardIcon size={18} className={dashboardActive ? 'text-[var(--gold-300)]' : 'text-[var(--pine-200)]/80 group-hover:text-white'} />
              <span className="truncate">{dashboardLabel}</span>
            </Link>

            <Link
              href={overviewHref}
              onClick={() => isMobile && setDrawerOpen(false)}
              aria-current={overviewActive ? 'page' : undefined}
              className={cn(
                'group relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] no-underline transition-all',
                overviewActive
                  ? 'bg-[var(--pine-800)] font-semibold text-white shadow-sm ring-1 ring-white/15'
                  : 'font-medium text-[var(--pine-100)]/85 hover:bg-white/10 hover:text-white',
              )}
            >
              {overviewActive && (
                <span aria-hidden="true" className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-[var(--gold-300)]" />
              )}
              <LayersIcon size={18} className={overviewActive ? 'text-[var(--gold-300)]' : 'text-[var(--pine-200)]/80 group-hover:text-white'} />
              <span className="truncate">{overviewLabel}</span>
            </Link>
          </div>

          {/* Categorized Section Groups */}
          <div className="mt-5 grid gap-5">
            {groups.map(group => (
              <div key={group.id} className="grid gap-1">
                <div className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-[var(--pine-200)]/70">
                  {group.title}
                </div>
                {group.items.map(item => {
                  const active = isHrefActive(pathname, item.href, false);
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => isMobile && setDrawerOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'group relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2 text-[13.5px] no-underline transition-all',
                        active
                          ? 'bg-[var(--pine-800)] font-semibold text-white shadow-sm ring-1 ring-white/15'
                          : 'font-medium text-[var(--pine-100)]/85 hover:bg-white/10 hover:text-white',
                      )}
                    >
                      {active && (
                        <span aria-hidden="true" className="absolute inset-y-1.5 start-0 w-1 rounded-e-full bg-[var(--gold-300)]" />
                      )}
                      <AdminNavIcon
                        name={item.icon}
                        size={17}
                        className={active ? 'text-[var(--gold-300)]' : 'text-[var(--pine-200)]/80 group-hover:text-white'}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>

        {/* Security Footer */}
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] bg-[var(--pine-950)]/55 px-3 py-2.5 text-[12px] text-[var(--pine-100)]">
            <ShieldCheckIcon size={16} className="text-[var(--gold-300)]" />
            <span className="truncate">{securityBadge}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[272px] lg:shrink-0 lg:border-e lg:border-white/10">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label={brandTitle}>
          <div
            className="fixed inset-0 bg-[var(--pine-950)]/50 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 h-full w-[280px] max-w-[85vw] shadow-[var(--shadow-floating)]">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)]/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          {/* Start: Menu Trigger + Breadcrumb */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={menuOpenLabel}
              aria-expanded={drawerOpen}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] lg:hidden"
            >
              <MenuIcon size={20} />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <Link
                href={homeHref}
                className="hidden shrink-0 font-medium text-[var(--muted-foreground)] no-underline transition-colors hover:text-[var(--primary)] sm:inline"
              >
                {brandTitle}
              </Link>
              {activeMeta.groupTitle && (
                <>
                  <ChevronLeftIcon size={14} className="hidden text-[var(--text-muted)] sm:inline ltr:rotate-180" />
                  <span className="hidden truncate text-[var(--muted-foreground)] md:inline">{activeMeta.groupTitle}</span>
                </>
              )}
              <ChevronLeftIcon size={14} className="hidden text-[var(--text-muted)] sm:inline ltr:rotate-180" />
              <span className="truncate text-[14px] font-bold text-[var(--foreground)] sm:text-[15px]">
                {activeMeta.itemLabel}
              </span>
            </nav>
          </div>

          {/* End: Admin Profile Badge + Locale Switcher + Logout */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {profile.fullName && (
              <div className="hidden items-center gap-2.5 rounded-full border border-[var(--border)] bg-[var(--background)] py-1 pe-3 ps-1.5 sm:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--pine-50)] text-[12px] font-bold text-[var(--primary)]">
                  {getInitials(profile.fullName)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="max-w-[140px] truncate text-[13px] font-semibold text-[var(--foreground)]">
                    {profile.fullName}
                  </span>
                  <span className="rounded-full bg-[var(--pine-50)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                    {profile.roleLabel}
                  </span>
                </div>
              </div>
            )}

            <Link
              href={switchLocaleHref}
              className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
            >
              <GlobeIcon size={15} className="text-[var(--primary)]" />
              <span className="font-mono text-[12px] font-semibold">{switchLocaleLabel}</span>
            </Link>

            <form action={signOutAction}>
              <button
                type="submit"
                aria-label={logoutLabel}
                title={logoutLabel}
                className={buttonClasses({
                  variant: 'outline',
                  size: 'sm',
                  className:
                    'hover:border-[var(--status-rejected-border)] hover:bg-[var(--status-rejected-bg)] hover:text-[var(--status-rejected-fg)]',
                })}
              >
                <LogOutIcon size={15} />
                <span className="hidden sm:inline">{logoutLabel}</span>
              </button>
            </form>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
