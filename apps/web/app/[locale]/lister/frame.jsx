import Link from 'next/link';
import {notFound} from 'next/navigation';
import {buttonClasses} from '@makani/ui/components/button';
import copy from '@makani/i18n/property.json';
import commerceCopy from '@makani/i18n/commerce.json';
import viewingCopy from '@makani/i18n/viewings.json';

/** @typedef {keyof typeof copy} Locale */
/** @typedef {typeof copy.en} Copy */

/** @param {string} locale */
export function propertyCopy(locale) {
  if (locale !== 'ar' && locale !== 'en') notFound();
  return copy[locale];
}

/** @param {{locale: string, children: import('react').ReactNode}} props */
export function ListingFrame({locale,children}) {
  const t = propertyCopy(locale);
  return <main className="mx-auto grid max-w-6xl gap-7 px-4 py-8 sm:px-8">
    <nav className="flex flex-wrap gap-2" aria-label={t.dashboard}>
      <Link className={buttonClasses({variant:'outline'})} href={'/'+locale}>{t.home}</Link>
      <Link className={buttonClasses({variant:'outline'})} href={'/'+locale+'/lister/dashboard'}>{t.dashboard}</Link>
      <Link className={buttonClasses({variant:'outline'})} href={'/'+locale+'/account'}>{t.account}</Link>
      <Link className={buttonClasses({variant:'outline'})} href={'/'+locale+'/lister/plans'}>{(locale==='en'?commerceCopy.en:commerceCopy.ar).myPlan}</Link>
      <Link className={buttonClasses({variant:'outline'})} href={'/'+locale+'/lister/leads'}>{(locale==='en'?viewingCopy.en:viewingCopy.ar).title}</Link>
    </nav>
    {children}
  </main>;
}
