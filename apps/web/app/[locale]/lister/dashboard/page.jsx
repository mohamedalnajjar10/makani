import Link from 'next/link';
import {listProperties} from '@makani/api-client';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {AppLink} from '#components/app-link';
import {authenticatedOptions} from '../../account/session.mjs';
import {ListingFrame,propertyCopy} from '../frame.jsx';

const states = /** @type {const} */ (['DRAFT','PENDING_REVIEW','CHANGES_REQUESTED','PUBLISHED','REJECTED','SOLD','RENTED','EXPIRED','ARCHIVED','SUSPENDED']);

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,status?:string}>}} props */
export default async function Page({params,searchParams}) {
  const {locale} = await params;
  const {cursor,status} = await searchParams;
  const t = propertyCopy(locale);
  const base = '/'+locale+'/lister/properties';
  const response = await listProperties(cursor ? {cursor} : undefined,await authenticatedOptions()).catch(()=>null);
  const data = response?.status===200 ? response.data : null;
  return <ListingFrame locale={locale}>
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--pine-900)] p-6 text-white">
      <h1 className="text-3xl font-bold">{t.dashboard}</h1>
      {data&&<Link href={base+'/new'} className={buttonClasses({variant:'secondary'})}>{t.new}</Link>}
    </header>
    {!data ? <p>{response?.status===401||response?.status===403?t.noAccess:t.error}</p> : <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {['PUBLISHED','PENDING_REVIEW','CHANGES_REQUESTED','DRAFT'].map(key=><Card key={key} className="p-4">
          <p className="text-sm text-[var(--muted-foreground)]">{t[/** @type {typeof states[number]} */ (key)]}</p>
          <strong className="text-2xl tabular-nums">{data.stats[key]??0}</strong>
        </Card>)}
      </div>
      <section className="grid gap-4">
        <h2 className="text-2xl font-bold">{t.listings}</h2>
        <div className="flex flex-wrap gap-2">
          <Link className={buttonClasses({variant:status?'outline':'secondary',size:'sm'})} href={base}>{t.all}</Link>
          {states.filter(key=>data.stats[key]).map(key=><Link key={key} className={buttonClasses({variant:status===key?'secondary':'outline',size:'sm'})}
            href={base+'?status='+key}>{t[key]}</Link>)}
        </div>
        {data.items.filter(item=>!status||item.status===status).map(item=><Card key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <AppLink variant="cardTitle" href={base+'/'+item.id+'/edit'}>{item.editor?.content.title||item.ref}</AppLink>
            <p className="text-sm text-[var(--muted-foreground)]">{t[item.status]} · {t[item.purpose]} · {item.ref}</p>
            {item.editor?.reason&&<p>{item.editor.reason}</p>}
          </div>
          {item.status==='PUBLISHED'&&<Link className={buttonClasses({variant:'outline',size:'sm'})} href={'/'+locale+'/property/'+item.ref}>{t.public}</Link>}
        </Card>)}
        {!data.items.some(item=>!status||item.status===status)&&<p>{t.empty}</p>}
        {data.next&&<AppLink variant="inline" href={base+'?'+new URLSearchParams({cursor:data.next,...(status?{status}:{})})}>{t.more}</AppLink>}
      </section>
    </>}
  </ListingFrame>;
}
