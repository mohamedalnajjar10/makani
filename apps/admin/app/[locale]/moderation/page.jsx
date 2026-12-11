import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listModerationQueue} from '@makani/api-client';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import {Card} from '@makani/ui/components/card';
import {staffOptions} from '../commerce/session.mjs';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string}>}} props */
export default async function ModerationPage({params,searchParams}) {
  const {locale}=await params;
  if(locale!=='ar'&&locale!=='en') notFound();
  const {cursor}=await searchParams;
  const result=await listModerationQueue({cursor},await staffOptions()).catch(()=>null);
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale], base=`/${locale}/moderation`;
  const format=new Intl.DateTimeFormat(locale,{timeZone:'Africa/Cairo',dateStyle:'medium',timeStyle:'short'});
  return <main className="mx-auto grid max-w-4xl gap-4 p-6">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.title}</Link>
    <h1 className="text-2xl font-bold">{labels.moderation}</h1>
    {result?.status!==200 && <p role="alert">{common[locale].error}</p>}
    {result?.status===200 && result.data.items.length===0 && <p>{common[locale].none}</p>}
    {result?.status===200 && result.data.items.map(row=><Card key={row.id} className="grid gap-2 p-4">
      <Link className="font-semibold underline" href={`${base}/${row.id}`}>{row.ref} · {row.title}</Link>
      <p>{labels.publisher} · {row.publisher} · {format.format(new Date(row.submittedAt))}</p>
      <p>{[row.isNew&&labels.newPublisher,row.duplicate&&labels.duplicate,row.reports>0&&`${labels.report} ${row.reports}`].filter(Boolean).join(' · ')}</p>
    </Card>)}
    {result?.status===200&&result.data.next&&<Link href={`${base}?cursor=${encodeURIComponent(result.data.next)}`}>{common[locale].next}</Link>}
  </main>;
}
