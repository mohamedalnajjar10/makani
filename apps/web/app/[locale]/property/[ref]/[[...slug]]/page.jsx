import Link from 'next/link';
import {cache} from 'react';
import {notFound,permanentRedirect} from 'next/navigation';
import {getPublicProperty,getGovernorates,getCities,getDistricts,getCompounds} from '@makani/api-client';
import {listingRef} from '@makani/validation';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {apiOptions} from '../../../account/session.mjs';
import {propertyCopy} from '../../../lister/frame.jsx';

const load = cache(async (/** @type {string} */ ref)=>{
  if(!listingRef.safeParse(ref).success) notFound();
  const response = await getPublicProperty(ref,apiOptions);
  if(response.status!==200) notFound();
  return response.data;
});

/** @typedef {Promise<{locale:string,ref:string,slug?:string[]}>} Params */
/** @param {{params:Params}} props */
export async function generateMetadata({params}) {
  const {locale,ref} = await params;
  const listing = await load(ref);
  const path = locale==='en'?listing.canonicalPath.en:listing.canonicalPath.ar;
  const origin = process.env.MAKANI_WEB_ORIGIN||'http://127.0.0.1:3000';
  return {title:listing.title,description:listing.description,alternates:{canonical:new URL(path,origin).href}};
}

/** @param {number[]} areaIds @param {string} locale */
async function areaName(areaIds,locale) {
  const [governorateId,cityId,...rest] = areaIds;
  const govResponse = await getGovernorates(apiOptions).catch(()=>null);
  const gov = govResponse?.status===200?govResponse.data.find(item=>item.id===governorateId):null;
  if(!gov) return '';
  const [cities,districts,compounds] = await Promise.all([
    getCities(gov.slug,apiOptions).catch(()=>null),
    rest.length?getDistricts(String(cityId),apiOptions).catch(()=>null):null,
    rest.length?getCompounds(String(cityId),apiOptions).catch(()=>null):null,
  ]);
  const hierarchy = [gov,cities?.status===200?cities.data.find(item=>item.id===cityId):null];
  const children = [...(districts?.status===200?districts.data:[]),...(compounds?.status===200?compounds.data:[])];
  hierarchy.push(...rest.map(id=>children.find(item=>item.id===id)));
  return hierarchy.filter(item=>item!=null).map(item=>locale==='ar'?item.nameAr:item.nameEn).join(' · ');
}

/** @param {{params:Params}} props */
export default async function Page({params}) {
  const {locale,ref,slug} = await params;
  const t = propertyCopy(locale);
  const listing = await load(ref);
  if(slug?.length) permanentRedirect(locale==='en'?listing.canonicalPath.en:listing.canonicalPath.ar);
  const area = await areaName(listing.location.areaIds,locale);
  const price = new Intl.NumberFormat(locale==='ar'?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:0}).format(BigInt(listing.priceEgp));
  return <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-8">
    <Link href={'/'+locale} className={buttonClasses({variant:'outline',className:'justify-self-start'})}>{t.home}</Link>
    <header className="grid gap-2">
      <p className="text-sm text-[var(--muted-foreground)]">{t[listing.purpose]} · {listing.ref}</p>
      <h1 className="text-4xl font-bold">{listing.title}</h1>
      {area&&<p>{area}</p>}
    </header>
    {listing.images.length>0&&<section aria-label={t.photos} className="grid gap-3 md:grid-cols-3">
      {listing.images.map((image,index)=><img key={image.id}
        className={'aspect-[4/3] h-full w-full rounded-2xl bg-[var(--muted)] object-cover '+(index===0?'md:col-span-2 md:row-span-2':'')}
        src={'/listing-media/'+image.id+'/'+(index===0?'lg':'md')} alt={t.photo+' '+(index+1)}
        loading={index===0?'eager':'lazy'}/>)}
    </section>}
    <div className="grid items-start gap-4 md:grid-cols-[2fr_1fr]">
      <Card className="grid gap-3 p-6"><h2 className="text-xl font-bold">{t.description}</h2><p className="whitespace-pre-line">{listing.description}</p></Card>
      <Card className="grid gap-2 p-6"><h2 className="text-xl font-bold">{t.price}</h2>
        <p className="text-2xl font-bold">{price}{listing.rentPeriod?' · '+t[listing.rentPeriod]:''}</p>
      </Card>
    </div>
  </main>;
}
