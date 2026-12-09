import {notFound} from 'next/navigation';
import {getCategoryAttributes,getGovernorates,getProperty} from '@makani/api-client';
import {listingCursor,propertyCategories} from '@makani/validation';
import {apiOptions,authenticatedOptions} from '../../../../account/session.mjs';
import {ListingFrame,propertyCopy} from '../../../frame.jsx';
import Wizard from './wizard.jsx';

/** @param {{params:Promise<{locale:string,id:string}>,searchParams:Promise<{step?:string}>}} props */
export default async function Page({params,searchParams}) {
  const {locale,id} = await params;
  if (!listingCursor.safeParse(id).success) notFound();
  const t = propertyCopy(locale);
  const [listing,governorates,query] = await Promise.all([
    getProperty(encodeURIComponent(id),await authenticatedOptions()).catch(()=>null),getGovernorates(apiOptions).catch(()=>null),searchParams,
  ]);
  if (listing?.status===404||listing?.status===400) notFound();
  if (listing?.status!==200) return <ListingFrame locale={locale}><p>{t.noAccess}</p></ListingFrame>;
  const data = listing.data;
  const category = propertyCategories.find(item=>item.metadata.id===data.categoryId);
  const schema = category ? await getCategoryAttributes(category.metadata.slug,apiOptions).catch(()=>null) : null;
  const attributes = schema?.status===200
    ? /** @type {{properties?:Record<string,{type?:string,enum?:string[],minimum?:number,maximum?:number}>}} */ (schema.data.draft).properties??{} : {};
  const saved = data.editor?.content;
  const suggested = !saved?.location ? 2 : !saved.areaSqm ? 3 : !saved.priceEgp ? 4 : !data.editor?.photos.length ? 5 : !saved.title ? 6 : 7;
  const requested = Number(query.step);
  const step = Number.isInteger(requested)&&requested>=1&&requested<=7?requested:suggested;
  return <ListingFrame locale={locale}><Wizard locale={locale} t={t} initial={data} start={step}
    governorates={governorates?.status===200?governorates.data:[]} attributes={attributes}/></ListingFrame>;
}
