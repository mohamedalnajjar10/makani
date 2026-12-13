'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import siteInfo from '@makani/i18n/site-info.json';

export default function MissingPage() {
  const locale = usePathname().split('/')[1] === 'en' ? 'en' : 'ar';
  const labels = siteInfo[locale];
  return <main className="mx-auto grid max-w-3xl gap-4 px-4 py-16">
    <h1 className="text-3xl font-bold">{labels.missing.title}</h1>
    <p>{labels.missing.body[0]}</p>
    <Link className="w-fit underline" href={`/${locale}`}>{labels.home}</Link>
  </main>;
}
