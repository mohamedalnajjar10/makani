import Link from 'next/link';
import {linkClasses} from '@makani/ui/components/link';

/**
 * Standard Makani Next.js Link wrapper using unified design-system variants.
 * @param {import('next/link').LinkProps & Omit<import('react').AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
 *   variant?: 'inline' | 'subtle' | 'nav' | 'mobileNav' | 'footer' | 'breadcrumb' | 'cardTitle' | 'cardSurface' | 'onDark' | 'pill',
 *   active?: boolean,
 * }} props
 */
export function AppLink({variant = 'inline', active = false, className, ...props}) {
  return (
    <Link
      data-slot="link"
      aria-current={active ? 'page' : undefined}
      className={linkClasses({variant, active, className})}
      {...props}
    />
  );
}
