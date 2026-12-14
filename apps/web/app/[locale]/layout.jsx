import {Cairo, IBM_Plex_Mono, IBM_Plex_Sans} from 'next/font/google';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import messages from '@makani/i18n/messages.json';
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
  const safeLocale = locale === 'en' ? 'en' : 'ar';
  const dict = messages[safeLocale];
  return {
    title: `${dict.web} — ${dict.home.tagline}`,
    description: dict.home.description,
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
        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[var(--border)] px-4 py-6 text-sm text-[var(--muted-foreground)]">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href={`/${locale}/about`}>{info.about.title}</Link>
            <Link href={`/${locale}/how-it-works`}>{info.howItWorks.title}</Link>
            <Link href={`/${locale}/contact`}>{info.contact.title}</Link>
            <Link href={`/${locale}/privacy`}>{info.privacy.title}</Link>
            <Link href={`/${locale}/terms`}>{info.terms.title}</Link>
          </div>
          <span className="text-xs">{messages[locale].home.footerNote}</span>
        </footer>
      </body>
    </html>
  );
}
