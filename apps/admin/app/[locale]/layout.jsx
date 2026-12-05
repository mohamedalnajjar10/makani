import { notFound } from 'next/navigation';
/** @param {{children: import("react").ReactNode, params: Promise<{locale: string}>}} props */
export default async function Layout({children, params}) {
  const {locale} = await params;
  if (!['ar','en'].includes(locale)) notFound();
  return <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}><body>{children}</body></html>;
}
