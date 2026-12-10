import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {getAdminOverviewMetrics,getStaffQueues,listAuditEvents} from '@makani/api-client';
import {auditFilters} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {staffOptions} from '../../commerce/session.mjs';
import {reindex} from '../actions.mjs';

const indicators=/** @type {const} */ (['newListings','approved','rejected','newUsers','medianReviewSeconds','leads','recordedRevenueEgp']);
const field='rounded border p-2';

/** @param {{params:Promise<{locale:string,screen:string}>,searchParams:Promise<Record<string,string|undefined>>}} props */
export default async function OperationsPage({params,searchParams}) {
  const {locale,screen}=await params;
  if((locale!=='ar'&&locale!=='en')||(screen!=='metrics'&&screen!=='audit'&&screen!=='tools')) notFound();
  const query=await searchParams, labels=copy[locale], shared=common[locale];
  const normalized=auditFilters.safeParse(Object.fromEntries(Object.entries(query).filter(([,v])=>v)));
  const options=await staffOptions();
  const metrics=screen!=='audit'?await getAdminOverviewMetrics(options).catch(()=>null):null;
  const events=screen==='audit'&&normalized.success?await listAuditEvents(normalized.data,options).catch(()=>null):null;
  if(metrics?.status===401||metrics?.status===403||events?.status===401||events?.status===403) redirect(`/${locale}/commerce`);
  const queues=screen==='tools'&&metrics?.status===200?await getStaffQueues(options).catch(()=>null):null;
  const hasError=Boolean(query.error)||(screen==='audit'?events?.status!==200:metrics?.status!==200);
  const next=new URLSearchParams(Object.entries(query).flatMap(([key,value])=>key!=='cursor'&&value?[[key,value]]:[]));
  if(events?.status===200&&events.data.next) next.set('cursor',events.data.next);
  return <main className="mx-auto grid max-w-5xl gap-4 p-6">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.title}</Link>
    <h1 className="text-2xl font-bold">{labels[screen]}</h1>
    {hasError&&<p role="alert">{shared.error}</p>}
    {query.done&&<p role="status">{shared.saved}</p>}
    {screen==='metrics'&&metrics?.status===200&&<>
      <section className="grid gap-3 sm:grid-cols-3">
        {indicators.map(key=><Card key={key} className="grid gap-2 p-4">
          <h2 className="font-semibold">{labels[key]}</h2>
          <p className="text-2xl">{metrics.data[key]??labels.unavailable}</p>
        </Card>)}
      </section>
      <h2 className="font-semibold">{labels.distribution}</h2>
      <ul>{metrics.data.distributions.map(row=><li key={row.governorate+'-'+row.category}>{row.governorate} / {row.category} · {row.count}</li>)}</ul>
    </>}
    {screen==='audit'&&<>
      <form method="get" className="grid gap-3 sm:grid-cols-2">
        {/** @type {const} */ ([['actorId','actor'],['resourceId','entity'],['from','from'],['to','to']]).map(([name,label])=>(
          <label key={name} className="grid gap-1">{labels[label]}
            <input type={name.endsWith('Id')?'text':'date'} name={name} defaultValue={query[name]} className={field} />
          </label>
        ))}
        <button type="submit" className={buttonClasses({className:'w-fit'})}>{shared.filter}</button>
      </form>
      {events?.status===200&&events.data.items.map(event=><Card key={event.id} className="grid gap-2 p-4">
        <p>{event.event} · {event.createdAt}</p>
        <p>{labels.actor} · {event.actorId??'—'}</p>
        <p>{labels.entity} · {event.resourceId??'—'}</p>
        {event.changes&&<details>
          <summary className="cursor-pointer">{labels.diff}</summary>
          <pre dir="ltr" className="overflow-auto text-sm">{JSON.stringify(event.changes,null,2)}</pre>
        </details>}
      </Card>)}
      {events?.status===200&&events.data.next&&<Link href={`/${locale}/operations/audit?${next}`}>{shared.next}</Link>}
    </>}
    {screen==='tools'&&metrics?.status===200&&<>
      <form action={reindex.bind(null,locale)} className="flex flex-wrap gap-2">
        <button type="submit" name="action" value="reindex" className={buttonClasses()}>{labels.reindex}</button>
        <button type="submit" name="action" value="cache" className={buttonClasses({variant:'outline'})}>{labels.clearCache}</button>
      </form>
      <Card className="grid gap-2 p-4">
        <h2 className="font-semibold">{labels.queues}</h2>
        <Link href="/v1/admin/tools/bull-board" className="w-fit underline">{labels.bullBoard}</Link>
        {queues?.status===200?queues.data.pending.map(row=><p key={row.event}>{row.event} · {row.count}</p>):<p>{labels.unavailable}</p>}
      </Card>
    </>}
  </main>;
}
