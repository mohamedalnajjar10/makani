'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {linkClasses} from '@makani/ui/components/link';

/**
 * Lister section navigation bar with active-state highlighting.
 * @param {{
 *   items: Array<{href: string, label: string, exact?: boolean}>,
 *   navLabel: string,
 * }} props
 */
export function ListerNav({items, navLabel}) {
  const pathname = usePathname() || '';

  return (
    <nav
      aria-label={navLabel}
      className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-2 shadow-[var(--shadow-subtle)]"
    >
      {items.map(item => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={linkClasses({variant: 'nav', active})}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
