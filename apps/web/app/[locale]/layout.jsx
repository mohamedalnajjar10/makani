import {Cairo, IBM_Plex_Mono, IBM_Plex_Sans} from 'next/font/google';
import {notFound} from 'next/navigation';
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

  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className={`${cairo.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--background)] text-[var(--foreground)] antialiased">
        {children}
      </body>
    </html>
  );
}
