import {notFound, redirect} from 'next/navigation';
import {listFavorites} from '@makani/api-client';
import {favoriteCursor} from '@makani/validation';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {AppLink} from '#components/app-link';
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
      <AppLink href={`/${locale}/account`} variant="inline">{messages[locale].identity.account}</AppLink>
      <h1 className="text-2xl font-bold">{copy.title}</h1>
      {response?.status !== 200 && <p role="alert">{copy.error}</p>}
      {response?.status === 200 && response.data.items.length === 0 && <p>{copy.empty}</p>}
      {response?.status === 200 && response.data.items.map(item => (
        <Card key={item.propertyId} className="flex flex-wrap items-center justify-between gap-4 p-4">
          <AppLink href={`/${locale}/property/${encodeURIComponent(item.ref)}`} variant="cardTitle">{item.title}</AppLink>
          <FavoriteButton id={item.propertyId} locale={locale} saved />
        </Card>
      ))}
      {response?.status === 200 && response.data.next && (
        <AppLink href={`/${locale}/favorites?cursor=${response.data.next}`} variant="inline">{copy.next}</AppLink>
      )}
      </main>
    </>
  );
}
