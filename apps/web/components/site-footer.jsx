'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {linkClasses} from '@makani/ui/components/link';

/**
 * Unified site footer with active-route highlighting and accessible contrast.
 * @param {{
 *   links: Array<{href: string, label: string}>,
 *   note: string,
 *   navLabel: string,
 * }} props
 */
export function SiteFooter({links, note, navLabel}) {
  const pathname = usePathname() || '';

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--card)]/70">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-6 sm:px-6 lg:px-10">
        <nav aria-label={navLabel} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {links.map(item => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={linkClasses({variant: 'footer', active})}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <span className="text-[12px] text-[var(--muted-foreground)]">{note}</span>
      </div>
    </footer>
  );
}
