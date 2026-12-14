'use client';
import {useEffect,useState} from 'react';
import {listingLocation,propertyAmenities,propertyCategories} from '@makani/validation';
import {locationChildren} from '../../../actions.mjs';

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {NonNullable<Listing['editor']>['content']} Content */
/** @typedef {import('../../../frame.jsx').Copy} Copy */
export const inputClass = 'mt-1 block w-full rounded-lg border border-[var(--input)] bg-[var(--card)] px-3 py-2 focus-visible:outline-[var(--primary)]';

/** @param {{label:string,children:import('react').ReactNode}} props */
export function Field({label,children}) {
  return <label className="block min-w-0 text-sm font-semibold">{label}{children}</label>;
}

/** @param {string} value */
const number = value => value === '' ? undefined : Number(value);

/**
 * @param {{locale:string,t:Copy,governorates:import('@makani/api-client').GetGovernorates200Item[],
 * location:NonNullable<Content['location']>, setLocation:(value:NonNullable<Content['location']>)=>void}} props
 */
export function LocationFields({locale,t,governorates,location,setLocation}) {
  const [children,setChildren] = useState(/** @type {Awaited<ReturnType<typeof locationChildren>>} */ ({cities:[],districts:[],compounds:[]}));
  const governorate = governorates.find(item=>item.id===location.governorateId)?.slug;
  useEffect(()=>{
    let current = true;
    if (governorate) void locationChildren(governorate,location.cityId).then(items=>{if(current)setChildren(items);});
    else setChildren({cities:[],districts:[],compounds:[]});
    return ()=>{current=false;};
  },[governorate,location.cityId]);
  /** @param {{id:number,nameAr:string,nameEn:string}[]} rows */
  function options(rows) { return rows.map(item=><option key={item.id} value={item.id}>{locale==='ar'?item.nameAr:item.nameEn}</option>); }
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label={t.governorate}><select className={inputClass} value={location.governorateId||''} onChange={e=>setLocation({
      ...location,governorateId:Number(e.target.value),cityId:0,districtId:undefined,compoundId:undefined,
    })}><option value="">{t.choose}</option>{options(governorates)}</select></Field>
    <Field label={t.city}><select className={inputClass} value={location.cityId||''} onChange={e=>setLocation({
      ...location,cityId:Number(e.target.value),districtId:undefined,compoundId:undefined,
    })}><option value="">{t.choose}</option>{options(children.cities)}</select></Field>
    <Field label={t.district}><select className={inputClass} value={location.districtId??''} onChange={e=>setLocation({
      ...location,districtId:number(e.target.value),compoundId:undefined,
    })}><option value="">{t.optional}</option>{options(children.districts)}</select></Field>
    <Field label={t.compound}><select className={inputClass} value={location.compoundId??''} onChange={e=>setLocation({
      ...location,compoundId:number(e.target.value),
    })}><option value="">{t.optional}</option>{options(children.compounds)}</select></Field>
    <Field label={t.precision}><select className={inputClass} value={location.precision} onChange={e=>{
      const precision = listingLocation.shape.precision.parse(e.target.value);
      const center = children.cities.find(item=>item.id===location.cityId)?.center;
      setLocation({...location,precision,pin:precision==='AREA_ONLY'?undefined:location.pin??{lat:center?.latitude??30,lng:center?.longitude??31}});
    }}>{(['AREA_ONLY','APPROXIMATE','EXACT']).map(key=><option key={key} value={key}>{t[/** @type {'AREA_ONLY'|'APPROXIMATE'|'EXACT'} */ (key)]}</option>)}</select></Field>
    {location.pin&&<>
      <Field label={t.lat}><input className={inputClass} type="number" step="any" value={location.pin.lat} onChange={e=>setLocation({
        ...location,pin:{lat:Number(e.target.value),lng:location.pin?.lng??0},
      })}/></Field>
      <Field label={t.lng}><input className={inputClass} type="number" step="any" value={location.pin.lng} onChange={e=>setLocation({
        ...location,pin:{lng:Number(e.target.value),lat:location.pin?.lat??0},
      })}/></Field>
    </>}
  </div>;
}

/**
 * @param {{t:Copy,locale:string,listing:Listing,content:Content,change:(patch:Partial<Content>)=>void,
 * attributes:Record<string,{type?:string,enum?:string[],minimum?:number,maximum?:number}>}} props
 */
export function DetailFields({t,locale,listing,content,change,attributes}) {
  /** @param {string} key @param {string|number|boolean|undefined} value */
  function changeAttribute(key,value) {
    const next = {...content.attributes};
    if(value===undefined) delete next[key];
    else next[key]=value;
    change({attributes:next});
  }
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label={t.area}><input className={inputClass} type="number" min="1" step="any" value={content.areaSqm??''} onChange={e=>change({areaSqm:number(e.target.value)})}/></Field>
    {Object.entries(attributes).map(([key,field])=>{
      const label = t.attribute[/** @type {keyof Copy['attribute']} */ (key)];
      const value = content.attributes?.[key];
      return <Field key={key} label={label}>
        {field.enum || field.type==='boolean' ?
          <select className={inputClass} value={String(value??'')} onChange={e=>changeAttribute(key,e.target.value===''?undefined:
            field.type==='boolean'?e.target.value==='true':e.target.value)}>
            <option value="">{t.choose}</option>
            {field.enum?.map(v=><option key={v} value={v}>{t.attribute[/** @type {keyof Copy['attribute']} */ (v)]}</option>)}
            {field.type==='boolean'&&<><option value="true">{t.yes}</option><option value="false">{t.no}</option></>}
          </select> :
          <input className={inputClass} type={field.type==='integer'||field.type==='number'?'number':'text'} step={field.type==='integer'?1:'any'}
            min={field.minimum} max={field.maximum} value={String(value??'')} onChange={e=>changeAttribute(key,
              field.type==='integer'||field.type==='number'?number(e.target.value):e.target.value||undefined)}/>}
      </Field>;
    })}
    <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-3">
      <legend className="mb-2 font-semibold">{t.amenities}</legend>
      {propertyAmenities.filter(amenity=>amenity.categoryIds.includes(listing.categoryId)).map(amenity=><label key={amenity.id}>
        <input type="checkbox" checked={content.amenities?.includes(amenity.id)??false} onChange={e=>change({
          amenities:e.target.checked?[...(content.amenities??[]),amenity.id]:(content.amenities??[]).filter(id=>id!==amenity.id),
        })}/> {locale==='ar'?amenity.nameAr:amenity.nameEn}
      </label>)}
    </fieldset>
  </div>;
}

/** @param {{t:Copy,locale?:string,listing:Listing,content:Content,change:(patch:Partial<Content>)=>void}} props */
export function PriceFields({t,locale='ar',listing,content,change}) {
  const category = propertyCategories.find(item=>item.metadata.id===listing.categoryId);
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label={t.price}><input className={inputClass} inputMode="numeric" value={content.priceEgp??''} onChange={e=>change({priceEgp:e.target.value||undefined})}/></Field>
    <Field label={t.payment}><select className={inputClass} value={content.payment??'CASH'} onChange={e=>change({payment:e.target.value==='CASH'?'CASH':'INSTALLMENTS'})}>
      <option value="CASH">{t.CASH}</option><option value="INSTALLMENTS">{t.INSTALLMENTS}</option>
    </select></Field>
    {listing.purpose==='RENT'&&<Field label={t.rentPeriod}><select className={inputClass} value={content.rentPeriod??''} onChange={e=>change({
      rentPeriod:/** @type {Content['rentPeriod']} */ (e.target.value||undefined),
    })}><option value="">{t.choose}</option>{category?.metadata.allowedRentPeriods.map(period=><option key={period} value={period}>{t[/** @type {'DAILY'|'WEEKLY'|'MONTHLY'|'YEARLY'} */ (period)]}</option>)}</select></Field>}
    {content.areaSqm&&content.priceEgp&&/^\d+$/.test(content.priceEgp)&&<p>{t.priceSqm} · {Math.round(Number(content.priceEgp)/content.areaSqm).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US')}</p>}
  </div>;
}
