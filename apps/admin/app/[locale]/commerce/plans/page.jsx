import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listAdminPlanRequests} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {activateRequest,declineRequest} from '../actions.mjs';
import {staffOptions} from '../session.mjs';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,error?:string,done?:string,declined?:string}>}} props */
export default async function PlansQueue({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const query=await searchParams;
  const cursor=viewingId.optional().safeParse(query.cursor);
  if (!cursor.success) redirect(`/${locale}/commerce/plans`);
  const result=await listAdminPlanRequests({cursor:cursor.data},await staffOptions()).catch(()=>null);
  if (result?.status===401 || result?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale];
  return <main className="mx-auto grid max-w-4xl gap-5 px-4 py-8">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.packages}</Link>
    <h1 className="text-2xl font-bold">{labels.planQueue}</h1>
    {query.declined && <p role="status">{labels.DECLINED}</p>}
    {query.done && <p role="status">{labels.ACTIVATED}</p>}
    {(query.error || result?.status!==200) && <p role="alert">{labels.error}</p>}
    {result?.status===200 && result.data.items.length===0 && <p>{labels.none}</p>}
    {result?.status===200 && result.data.items.map(row=><Card key={row.id} className="grid gap-3 p-5">
      <h2 className="text-lg font-bold">{locale==='ar'?row.nameAr:row.nameEn}</h2>
      {row.agency && <p>{row.agency}</p>}
      {row.note && <p>{row.note}</p>}
      <a dir="ltr" className="w-fit underline" href={`tel:${row.phone}`}>{row.phone}</a>
      <form action={activateRequest.bind(null,locale,row.userId,row.id,randomUUID())} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">{labels.revenueRef}<input name="externalRef" maxLength={120} className="rounded-md border p-2" /></label>
        <label className="grid gap-1">{labels.externalRevenue}<input name="revenue" inputMode="numeric" className="rounded-md border p-2" /></label>
        <button className={buttonClasses()} type="submit">{labels.activate}</button>
      </form>
      <form action={declineRequest.bind(null,locale,row.id)} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">{labels.reason}<input name="reason" maxLength={240} required className="rounded-md border p-2" /></label>
        <button className={buttonClasses({variant:'outline'})} type="submit">{labels.declinePlan}</button>
      </form>
    </Card>)}
    {result?.status===200 && result.data.next && <Link className="underline" href={`/${locale}/commerce/plans?cursor=${result.data.next}`}>{labels.next}</Link>}
  </main>;
}
