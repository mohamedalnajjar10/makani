import {notFound} from 'next/navigation';
import {createTranslator} from 'next-intl';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/card';
import '@makani/ui/styles.css';
export default async function Page({params}) {
  const {locale} = await params;
  if (!Object.hasOwn(messages,locale)) notFound();
  const t = createTranslator({locale, messages: messages[locale]});
  return <main><Card><h1>{t('admin')}</h1></Card></main>;
}
