import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listStaffTaxonomy,listStaffSynonyms} from '@makani/api-client';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {staffOptions} from '../../commerce/session.mjs';
import {applySynonyms,editSynonym,editTaxonomy} from '../actions.mjs';

const field='rounded border p-2';

/** @param {{params:Promise<{locale:string,screen:string}>,searchParams:Promise<{cursor?:string,error?:string,done?:string}>}} props */
export default async function StaffSettings({params,searchParams}) {
  const {locale,screen}=await params;
  if((locale!=='ar'&&locale!=='en')||(screen!=='taxonomy'&&screen!=='synonyms')) notFound();
  const {cursor,error,done}=await searchParams;
  const options=await staffOptions();
  const items=screen==='taxonomy'?await listStaffTaxonomy(options).catch(()=>null):null;
  const synonyms=screen==='synonyms'?await listStaffSynonyms({cursor},options).catch(()=>null):null;
  const result=items??synonyms;
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale], shared=common[locale];
  return <main className="mx-auto grid max-w-4xl gap-4 p-6">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.title}</Link>
    <h1 className="text-2xl font-bold">{labels[screen]}</h1>
    {(error||result?.status!==200)&&<p role="alert">{shared.error}</p>}
    {done&&<p role="status">{shared.saved}</p>}
    {items?.status===200&&items.data.map(item=><Card key={item.kind+'-'+item.id} className="grid gap-3 p-4">
      <p className="font-semibold">{locale==='ar'?item.nameAr:item.nameEn} · {labels[item.kind]}</p>
      <form className="flex flex-wrap items-end gap-3" action={editTaxonomy.bind(null,locale,item.kind,item.id)}>
        <label className="grid gap-1">{labels.order}<input name="order" type="number" min={0} max={1000}
          required defaultValue={item.order} className={field} /></label>
        <label className="flex gap-1"><input name="active" type="checkbox" defaultChecked={item.active} />{shared.active}</label>
        {item.purposes&&<fieldset className="flex gap-2">
          <legend>{shared.purpose}</legend>
          <label><input type="checkbox" name="purpose" value="SALE" defaultChecked={item.purposes.includes('SALE')} /> {shared.sale}</label>
          <label><input type="checkbox" name="purpose" value="RENT" defaultChecked={item.purposes.includes('RENT')} /> {shared.rent}</label>
        </fieldset>}
        <button type="submit" className={buttonClasses({variant:'secondary'})}>{shared.save}</button>
      </form>
    </Card>)}
    {synonyms?.status===200&&<>
      <form action={applySynonyms.bind(null,locale)}><button type="submit" className={buttonClasses()}>{labels.applySynonyms}</button></form>
      <Card className="p-4">
        <form action={editSynonym.bind(null,locale)} className="grid gap-2">
          <label className="grid gap-1">{labels.term}<input name="term" className={field} required maxLength={80} /></label>
          <label className="grid gap-1">{labels.words}<textarea name="values" className={field} required maxLength={1215} /></label>
          <button type="submit" className={buttonClasses({variant:'secondary',className:'w-fit'})}>{shared.save}</button>
        </form>
      </Card>
      {synonyms.data.items.map(item=><Card key={item.term} className="p-4">
        <form action={editSynonym.bind(null,locale)} className="grid gap-2">
          <h2 className="font-semibold">{item.term}</h2>
          <input name="term" type="hidden" value={item.term} />
          <label className="grid gap-1">{labels.words}<textarea name="values" className={field} required maxLength={1215}
            defaultValue={item.values.join('\n')} /></label>
          <div className="flex gap-2">
            <button type="submit" className={buttonClasses({variant:'secondary'})}>{shared.save}</button>
            <button type="submit" name="action" value="delete" formNoValidate className={buttonClasses({variant:'outline'})}>{labels.delete}</button>
          </div>
        </form>
      </Card>)}
      {synonyms.data.next&&<Link href={`/${locale}/settings/synonyms?cursor=${encodeURIComponent(synonyms.data.next)}`}>{shared.next}</Link>}
    </>}
  </main>;
}
