import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listAdminSponsors} from '@makani/api-client';
import {sponsorType} from '@makani/validation';
import copy from '@makani/i18n/sponsors.json';
import common from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {cairoDateTimeInput} from '@makani/ui/lib/cairo-time';
import {editSponsor} from '../commerce/actions.mjs';
import {staffOptions} from '../commerce/session.mjs';

const field='rounded-md border p-2';
/** @typedef {import('@makani/api-client').ListAdminSponsors200ItemsItem} ExistingSlot */

/** @param {{locale:'ar'|'en',id:string,slot?:ExistingSlot}} props */
function SponsorEditor({locale,id,slot}) {
  const labels=copy[locale];
  return <Card className="grid gap-2 p-4">
    <form action={editSponsor.bind(null,locale,id)} className="grid gap-3">
      <select aria-label={labels.title} name="type" className={field} defaultValue={slot?.type??'HOME_BANNER'}>
        {sponsorType.options.map(type=><option key={type} value={type}>{labels[type]}</option>)}
      </select>
      <div className="grid gap-3 md:grid-cols-2">
        {/** @type {const} */ (['nameAr','nameEn','image','target']).map(name=><label key={name} className="grid gap-1">{labels[name]}
          <input name={name} required className={field} defaultValue={name==='image'?slot?.imageUrl:name==='target'?slot?.targetUrl:slot?.[name]} />
        </label>)}
        {/** @type {const} */ (['gov','city','district','category']).map(name=><label key={name} className="grid gap-1">{labels[name]}
          <input name={name} type="number" min={1} className={field} defaultValue={slot?.[name]??''} />
        </label>)}
        {/** @type {const} */ (['startsAt','endsAt']).map(name=><label key={name} className="grid gap-1">{labels[name]}
          <input name={name} type="datetime-local" required className={field} defaultValue={slot ? cairoDateTimeInput(slot[name]) : undefined} />
        </label>)}
        <label className="grid gap-1">{labels.priority}<input name="priority" type="number" min={0} max={100} className={field} defaultValue={slot?.priority??0} required /></label>
        <label className="flex items-center gap-2"><input name="active" type="checkbox" defaultChecked={slot?.active??true} />{labels.active}</label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClasses()}>{labels.save}</button>
        {slot?.active&&<button type="submit" name="action" value="disable" formNoValidate className={buttonClasses({variant:'outline'})}>{labels.disable}</button>}
      </div>
    </form>
    {slot&&<p>{labels.impressions} · {slot.impressions} / {labels.clicks} · {slot.clicks}</p>}
  </Card>;
}

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{error?:string,done?:string,cursor?:string}>}} props */
export default async function SponsorAdminPage({params,searchParams}) {
  const {locale}=await params;
  if(locale!=='ar'&&locale!=='en') notFound();
  const {cursor,error,done}=await searchParams;
  const result=await listAdminSponsors({cursor},await staffOptions()).catch(()=>null);
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale];
  return <main className="mx-auto grid max-w-4xl gap-4 px-4 py-8">
    <Link href={`/${locale}/commerce`} className="w-fit underline">{common[locale].packages}</Link>
    <h1 className="text-2xl font-bold">{labels.title}</h1>
    {done&&<p role="status">{common[locale].saved}</p>}
    {(error||result?.status!==200)&&<p role="alert">{common[locale].error}</p>}
    <details className="grid gap-2"><summary className="cursor-pointer">{labels.newSlot}</summary><SponsorEditor locale={locale} id={randomUUID()} /></details>
    {result?.status===200&&result.data.items.map(slot=><SponsorEditor key={slot.id} id={slot.id} slot={slot} locale={locale} />)}
    {result?.status===200&&result.data.next&&<Link href={`/${locale}/sponsored-slots?cursor=${result.data.next}`} className="underline">{common[locale].next}</Link>}
  </main>;
}
