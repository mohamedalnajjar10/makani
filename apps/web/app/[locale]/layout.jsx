import {Cairo, IBM_Plex_Mono, IBM_Plex_Sans} from 'next/font/google';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import siteInfo from '@makani/i18n/site-info.json';
import '@makani/ui/styles.css';
import {buildRobots} from '#lib/seo';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-cairo',
  display: 'swap',
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

/** @param {{params: Promise<{locale: string}>}} props */
export async function generateMetadata({params}) {
  const {locale} = await params;
  return {
    title: locale === 'en' ? 'Makani — Egyptian Real Estate' : 'مكاني — منصة العقارات المصرية',
    description: locale === 'en'
      ? 'Verified properties for sale and rent across Egypt with transparent EGP pricing and privacy-first location maps.'
      : 'ابحث عن عقارات للبيع والإيجار في جميع محافظات مصر بأسعار واضحة بالجنيه المصري وخرائط تحمي الخصوصية.',
    robots: buildRobots(),
  };
}

/** @param {{children: import('react').ReactNode, params: Promise<{locale: string}>}} props */
export default async function Layout({children, params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const info = siteInfo[locale];

  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className={`${cairo.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--background)] text-[var(--foreground)] antialiased">
        {children}
        <footer className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-2 px-4 py-6 text-sm">
          <Link href={`/${locale}/about`}>{info.about.title}</Link>
          <Link href={`/${locale}/how-it-works`}>{info.howItWorks.title}</Link>
          <Link href={`/${locale}/contact`}>{info.contact.title}</Link>
          {process.env.MAKANI_ENV !== 'production' && <>
            <Link href={`/${locale}/privacy`}>{info.privacy.title}</Link>
            <Link href={`/${locale}/terms`}>{info.terms.title}</Link>
          </>}
        </footer>
      </body>
    </html>
  );
}
