'use client';

import {useState} from 'react';
import Link from 'next/link';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {
  BuildingIcon,
  CalendarIcon,
  HeartIcon,
  LockIcon,
  PlusIcon,
  UserIcon,
} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';

/**
 * @typedef {'profile' | 'listings' | 'viewings' | 'favorites' | 'security'} AccountSectionId
 */

/**
 * Responsive My Account dashboard shell with desktop sidebar navigation,
 * mobile scrollable tab bar, interactive KPI summary, and unified design tokens.
 * @param {{
 *   locale: 'ar' | 'en',
 *   user: {fullName: string, role: string, phoneVerified: boolean},
 *   initialSection?: AccountSectionId,
 *   counts: {listings: number, favorites: number, viewings: number, savedSearches: number},
 *   logoutControl: import('react').ReactNode,
 *   profileContent: import('react').ReactNode,
 *   listingsContent: import('react').ReactNode,
 *   viewingsContent: import('react').ReactNode,
 *   favoritesContent: import('react').ReactNode,
 *   securityContent: import('react').ReactNode,
 * }} props
 */
export function AccountDashboard({
  locale,
  user,
  initialSection = 'profile',
  counts,
  logoutControl,
  profileContent,
  listingsContent,
  viewingsContent,
  favoritesContent,
  securityContent,
}) {
  const [activeSection, setActiveSection] = useState(/** @type {AccountSectionId} */ (initialSection));
  const dict = messages[locale];
  const copy = dict.identity;
  const authUi = dict.authUi;
  const roleLabel = user.role === 'LISTER' ? copy.lister : copy.seeker;

  /** @type {Array<{id: AccountSectionId, label: string, count?: number, Icon: typeof UserIcon}>} */
  const sections = [
    {id: 'profile', label: authUi.navProfile, Icon: UserIcon},
    {id: 'listings', label: authUi.navListings, count: user.role === 'LISTER' ? counts.listings : undefined, Icon: BuildingIcon},
    {id: 'viewings', label: authUi.navViewings, count: counts.viewings, Icon: CalendarIcon},
    {id: 'favorites', label: authUi.navFavorites, count: counts.favorites + counts.savedSearches, Icon: HeartIcon},
    {id: 'security', label: authUi.navSecurity, Icon: LockIcon},
  ];

  /** @type {Record<AccountSectionId, import('react').ReactNode>} */
  const panels = {
    profile: profileContent,
    listings: listingsContent,
    viewings: viewingsContent,
    favorites: favoritesContent,
    security: securityContent,
  };

  /** @type {Array<{target: AccountSectionId, label: string, value: number}>} */
  const kpis = [
    {target: 'listings', label: authUi.statListingsLabel, value: counts.listings},
    {target: 'viewings', label: authUi.statViewingsLabel, value: counts.viewings},
    {target: 'favorites', label: authUi.statFavoritesLabel, value: counts.favorites},
    {target: 'favorites', label: authUi.statSearchesLabel, value: counts.savedSearches},
  ];

  return (
    <div className="grid gap-6">
      {/* Profile Summary Banner */}
      <section className="overflow-hidden rounded-[var(--radius-xl)] bg-gradient-to-br from-[var(--pine-900)] via-[var(--pine-900)] to-[var(--pine-950)] text-white shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-6 sm:px-8">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--pine-800)] text-[22px] font-bold text-[var(--gold-300)] ring-2 ring-[var(--pine-200)]/40">
              {user.fullName.slice(0, 1)}
            </div>
            <div className="grid gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[22px] font-bold text-white">{copy.account}</h1>
                <StatusBadge status="published">{authUi.signedInBadge}</StatusBadge>
                <StatusBadge status={user.phoneVerified ? 'published' : 'pending'}>
                  {user.phoneVerified ? authUi.phoneVerifiedBadge : authUi.phonePendingBadge}
                </StatusBadge>
              </div>
              <p className="text-[15px] text-[var(--pine-100)]">
                <b className="text-white">{user.fullName}</b> · {roleLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/${locale}/lister/properties/new`}
              className={buttonClasses({variant: 'inverse', size: 'md'})}
            >
              <PlusIcon size={16} />
              <span>{dict.nav.addProperty}</span>
            </Link>
            {logoutControl}
          </div>
        </div>

        {/* Interactive KPI Strip */}
        <div className="grid grid-cols-2 border-t border-white/12 bg-black/15 sm:grid-cols-4">
          {kpis.map(kpi => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => setActiveSection(kpi.target)}
              className="flex cursor-pointer flex-col items-start gap-0.5 border-e border-white/10 px-5 py-3.5 text-start transition-colors last:border-e-0 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
            >
              <span className="font-mono text-[20px] font-bold text-[var(--gold-300)] tabular-nums">
                {kpi.value}
              </span>
              <span className="text-[12px] font-medium text-[var(--pine-100)]">{kpi.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Responsive Workspace Grid: Mobile Tabs + Desktop Sidebar */}
      <div className="grid gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
        <aside className="lg:sticky lg:top-[88px]">
          <nav
            role="tablist"
            aria-label={authUi.dashboardNavLabel}
            className="flex gap-1.5 overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-2 shadow-[var(--shadow-subtle)] lg:grid lg:gap-1 lg:overflow-visible"
          >
            {sections.map(({id, label, count, Icon}) => {
              const active = activeSection === id;
              void Icon;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`account-tab-${id}`}
                  aria-selected={active}
                  aria-controls={`account-panel-${id}`}
                  onClick={() => setActiveSection(id)}
                  className={`flex shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-3.5 py-2.5 text-[14px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] lg:w-full ${
                    active
                      ? 'bg-[var(--accent)] font-semibold text-[var(--primary)] ring-1 ring-inset ring-[var(--primary)]/20'
                      : 'font-medium text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <Icon size={17} className={active ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)]'} />
                    <span>{label}</span>
                  </span>
                  {typeof count === 'number' && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                        active
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div
          role="tabpanel"
          id={`account-panel-${activeSection}`}
          aria-labelledby={`account-tab-${activeSection}`}
          className="grid min-w-0 gap-6"
        >
          {panels[activeSection]}
        </div>
      </div>
    </div>
  );
}
