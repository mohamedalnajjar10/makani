import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listFavorites} from '@makani/api-client';
import {favoriteCursor} from '@makani/validation';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {SiteWebHeader} from '#components/site-web-header';
import {authenticatedOptions} from '../account/session.mjs';
import {FavoriteButton} from './button.jsx';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string}>}} props */
export default async function FavoritesPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const cursor = favoriteCursor.safeParse((await searchParams).cursor);
  if (!cursor.success) redirect(`/${locale}/favorites`);
  const response = await listFavorites({cursor: cursor.data}, await authenticatedOptions()).catch(() => null);
  if (response?.status === 401) redirect(`/${locale}/account`);
  const copy = messages[locale].favorites;

  return (
    <>
      <SiteWebHeader locale={locale} switchPath="/favorites" />
      <main className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-8">
      <Link href={`/${locale}/account`} className="w-fit underline">{messages[locale].identity.account}</Link>
      <h1 className="text-2xl font-bold">{copy.title}</h1>
      {response?.status !== 200 && <p role="alert">{copy.error}</p>}
      {response?.status === 200 && response.data.items.length === 0 && <p>{copy.empty}</p>}
      {response?.status === 200 && response.data.items.map(item => (
        <Card key={item.propertyId} className="flex flex-wrap items-center justify-between gap-4 p-4">
          <Link href={`/${locale}/property/${encodeURIComponent(item.ref)}`} className="font-semibold underline">{item.title}</Link>
          <FavoriteButton id={item.propertyId} locale={locale} saved />
        </Card>
      ))}
      {response?.status === 200 && response.data.next && (
        <Link href={`/${locale}/favorites?cursor=${response.data.next}`} className="w-fit underline">{copy.next}</Link>
      )}
      </main>
    </>
  );
}
