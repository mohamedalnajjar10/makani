import {notFound} from 'next/navigation';
import Link from 'next/link';
import {createTranslator} from 'next-intl';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import '@makani/ui/styles.css';
/** @param {{params: Promise<{locale: string}>}} props */
export default async function Page({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const t = createTranslator({locale, messages: messages[locale]});
  return <main><Card><h1>{t('admin')}</h1><Link href={`/${locale}/locations`}>{t('locationAdmin.title')}</Link></Card></main>;
}
