import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listAdminCompoundLeads} from '@makani/api-client';
import {compoundLeadStatus} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {updateConsultation} from '../actions.mjs';
import {staffOptions} from '../session.mjs';

const field='rounded-md border p-2';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,compoundId?:string,budgetMin?:string,budgetMax?:string,error?:string,done?:string}>}} props */
export default async function ConsultationQueue({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const {cursor,compoundId,budgetMin,budgetMax,error,done}=await searchParams;
  const query={cursor,compoundId:compoundId||undefined,budgetMin:budgetMin||undefined,budgetMax:budgetMax||undefined};
  const result=await listAdminCompoundLeads(query,await staffOptions()).catch(()=>null);
  if (result?.status===401 || result?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale];
  const next=new URLSearchParams();
  for (const [key,value] of Object.entries(query)) if (value && key!=='cursor') next.set(key,value);
  if (result?.status===200 && result.data.next) next.set('cursor',result.data.next);
  return <main className="mx-auto grid max-w-4xl gap-5 px-4 py-8">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.packages}</Link>
    <h1 className="text-2xl font-bold">{labels.leadQueue}</h1>
    <form method="get" className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1">{labels.compoundId}<input inputMode="numeric" name="compoundId" className={field} defaultValue={compoundId} /></label>
      <label className="grid gap-1">{labels.minBudget}<input inputMode="numeric" name="budgetMin" className={field} defaultValue={budgetMin} /></label>
      <label className="grid gap-1">{labels.maxBudget}<input inputMode="numeric" name="budgetMax" className={field} defaultValue={budgetMax} /></label>
      <button type="submit" className={buttonClasses({variant:'secondary'})}>{labels.filter}</button>
    </form>
    {done && <p role="status">{labels.saved}</p>}
    {(error || result?.status!==200) && <p role="alert">{labels.error}</p>}
    {result?.status===200 && result.data.items.length===0 && <p>{labels.none}</p>}
    {result?.status===200 && result.data.items.map(row=><Card key={row.id} className="grid gap-3 p-5">
      <h2 className="text-lg font-bold">{row.fullName} · {row.unitType}</h2>
      <p>{labels.compoundId} {row.compoundId} · {labels[row.status]}{row.budgetEgp&&` · ${row.budgetEgp}`}</p>
      <a dir="ltr" className="w-fit underline" href={`tel:${row.phone}`}>{row.phone}</a>
      <form action={updateConsultation.bind(null,locale,row.id)} className="grid gap-3">
        <select aria-label={labels.stage} name="status" defaultValue={row.status} className={field}>
          {compoundLeadStatus.options.map(status=><option key={status} value={status}>{labels[status]}</option>)}
        </select>
        <label className="grid gap-1">{labels.assignee}<input name="assignee" className={field} defaultValue={row.assignee??''} maxLength={120} /></label>
        <label className="grid gap-1">{labels.notes}<textarea name="note" className={field} defaultValue={row.note??''} maxLength={500} /></label>
        <button className={buttonClasses({className:'w-fit'})} type="submit">{labels.save}</button>
      </form>
    </Card>)}
    {result?.status===200 && result.data.next&&<Link className="underline" href={`/${locale}/commerce/compound-leads?${next}`}>{labels.next}</Link>}
  </main>;
}
