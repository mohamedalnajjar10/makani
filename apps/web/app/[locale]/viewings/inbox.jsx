import Link from 'next/link';
import {redirect} from 'next/navigation';
import {listListerViewings,listSeekerViewings} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/viewings.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {SiteWebHeader} from '#components/site-web-header';
import {authenticatedOptions} from '../account/session.mjs';
import {formatViewingTime} from './controls.jsx';

/** @param {{locale:'ar'|'en',scope:'owner'|'seeker',cursor?:string,error?:string}} props */
export async function ViewingInbox({locale,scope,cursor,error}) {
  const path=scope==='owner'?'/lister/leads':'/viewings';
  const normalized=viewingId.optional().safeParse(cursor);
  if (!normalized.success) redirect(`/${locale}${path}`);
  const loader=scope==='owner'?listListerViewings:listSeekerViewings;
  const response=await loader({cursor:normalized.data},await authenticatedOptions()).catch(()=>null);
  if (response?.status===401 || response?.status===403) redirect(`/${locale}/account`);
  const labels=copy[locale];
  return (
    <>
      <SiteWebHeader locale={locale} switchPath={path} />
      <main className="mx-auto grid max-w-3xl gap-4 px-4 py-8">
      <Link href={`/${locale}/account`} className="w-fit underline">{messages[locale].identity.account}</Link>
      <h1 className="text-2xl font-bold">{labels.title}</h1>
      {(response?.status!==200 || error) && <p role="alert">{labels.error}</p>}
      {response?.status===200 && response.data.items.length===0 && <p>{labels.empty}</p>}
      {response?.status===200 && response.data.items.map(row=>(
        <Card key={row.id} className="grid gap-2 p-4">
          <Link href={`/${locale}/viewings/${row.id}`} className="w-fit font-semibold underline">{row.ref}</Link>
          <p>{labels.actions[row.status]}</p>
          {row.confirmedStartsAt && <p>{formatViewingTime(locale,row.confirmedStartsAt)} · {labels.timezone}</p>}
        </Card>
      ))}
      {response?.status===200 && response.data.next && (
        <Link href={`/${locale}${path}?cursor=${response.data.next}`} className="underline">{messages[locale].favorites.next}</Link>
      )}
      </main>
    </>
  );
}
