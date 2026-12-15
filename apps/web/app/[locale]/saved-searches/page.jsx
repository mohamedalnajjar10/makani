import {notFound, redirect} from 'next/navigation';
import {listSavedSearches} from '@makani/api-client';
import {favoriteCursor} from '@makani/validation';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {AppLink} from '#components/app-link';
import {SiteWebHeader} from '#components/site-web-header';
import {authenticatedOptions} from '../account/session.mjs';
import {changeSavedSearch} from './actions.mjs';
import {SavedSearchPreferences} from './preferences.jsx';

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{cursor?: string, error?: string}>}} props */
export default async function SavedSearchesPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const query = await searchParams;
  const cursor = favoriteCursor.safeParse(query.cursor);
  if (!cursor.success) redirect(`/${locale}/saved-searches`);
  const response = await listSavedSearches({cursor: cursor.data}, await authenticatedOptions()).catch(() => null);
  if (response?.status === 401) redirect(`/${locale}/account`);
  const copy = messages[locale].savedSearches;
  return (
    <>
      <SiteWebHeader locale={locale} switchPath="/saved-searches" />
      <main className="mx-auto grid w-full max-w-4xl gap-5 px-4 py-8">
      <AppLink href={`/${locale}/search`} variant="inline">{messages[locale].search.navSearch}</AppLink>
      <h1 className="text-2xl font-bold">{copy.title}</h1>
      {(response?.status !== 200 || query.error) && <p role="alert">{copy.error}</p>}
      {response?.status === 200 && response.data.items.length === 0 && <p>{copy.empty}</p>}
      {response?.status === 200 && response.data.items.map(search => {
        const filters = new URLSearchParams(Object.entries(search.filters).map(([key, value]) => [key, String(value)]));
        return (
          <Card key={search.id} className="grid gap-4 p-5">
            <AppLink href={`/${locale}/search?${filters}`} variant="cardTitle">{search.name}</AppLink>
            <form action={changeSavedSearch.bind(null, locale, search.id)} className="grid gap-4">
              <SavedSearchPreferences locale={locale} search={search} />
              <div className="flex flex-wrap gap-3">
                <SubmitButton variant="secondary">{copy.update}</SubmitButton>
                <SubmitButton name="operation" value="delete" formNoValidate variant="destructive">{copy.remove}</SubmitButton>
              </div>
            </form>
          </Card>
        );
      })}
      {response?.status === 200 && response.data.next && (
        <AppLink href={`/${locale}/saved-searches?cursor=${response.data.next}`} variant="inline">{messages[locale].favorites.next}</AppLink>
      )}
      </main>
    </>
  );
}
