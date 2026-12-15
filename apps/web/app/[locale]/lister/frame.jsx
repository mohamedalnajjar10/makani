import {notFound} from 'next/navigation';
import copy from '@makani/i18n/property.json';
import commerceCopy from '@makani/i18n/commerce.json';
import viewingCopy from '@makani/i18n/viewings.json';
import {ListerNav} from './lister-nav.jsx';

/** @typedef {keyof typeof copy} Locale */
/** @typedef {typeof copy.en} Copy */

/** @param {string} locale */
export function propertyCopy(locale) {
  if (locale !== 'ar' && locale !== 'en') notFound();
  return copy[locale];
}

/** @param {{locale: string, children: import('react').ReactNode}} props */
export function ListingFrame({locale, children}) {
  const t = propertyCopy(locale);
  return (
    <main className="mx-auto grid max-w-6xl gap-7 px-4 py-8 sm:px-8">
      <ListerNav
        navLabel={t.dashboard}
        items={[
          {href: `/${locale}`, label: t.home, exact: true},
          {href: `/${locale}/lister/dashboard`, label: t.dashboard},
          {href: `/${locale}/account`, label: t.account},
          {href: `/${locale}/lister/plans`, label: (locale === 'en' ? commerceCopy.en : commerceCopy.ar).myPlan},
          {href: `/${locale}/lister/leads`, label: (locale === 'en' ? viewingCopy.en : viewingCopy.ar).title},
        ]}
      />
      {children}
    </main>
  );
}
