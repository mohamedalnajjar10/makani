'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState} from 'react';
import {Button,buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {listingContent,listingLocation,propertyCategories} from '@makani/validation';
import {moveListing,saveDraft} from '../../../actions.mjs';
import {DetailFields,Field,inputClass,LocationFields,PriceFields} from './fields.jsx';
import Photos from './photos.jsx';

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {import('@makani/api-client').ActOnPropertyBodyAction} Action */
/** @typedef {NonNullable<Listing['editor']>['content']} Content */
/** @typedef {import('../../../frame.jsx').Copy} Copy */
const steps = /** @type {const} */ (['purpose','location','details','price','photos','copy','review']);
const editable = ['DRAFT','PUBLISHED','CHANGES_REQUESTED','EXPIRED','RENTED'];
const withdrawable = [...editable,'PENDING_REVIEW','SOLD','REJECTED'];
const emptyLocation = /** @type {const} */ ({governorateId:0,cityId:0,precision:'AREA_ONLY'});
const validationSteps = /** @type {const} */ ({
  location:[2,'location'], areaSqm:[3,'area'], attributes:[3,'details'], amenities:[3,'amenities'],
  priceEgp:[4,'price'], payment:[4,'payment'], rentPeriod:[4,'rentPeriod'],
  title:[6,'title'], titleEn:[6,'titleEn'], description:[6,'description'],
});

/**
 * @param {{locale:string,t:Copy,initial:Listing,start:number,governorates:import('@makani/api-client').GetGovernorates200Item[],
 * attributes:Record<string,{type?:string,enum?:string[],minimum?:number,maximum?:number}>}} props
 */
export default function Wizard({locale,t,initial,start,governorates,attributes}) {
  const router = useRouter();
  const [listing,setListing] = useState(initial);
  const [step,setStep] = useState(start);
  const [photos,setPhotos] = useState(initial.editor?.photos??[]);
  const [content,setContent] = useState(/** @type {Content} */ ({
    attributes:{},amenities:[],payment:'CASH',...(initial.purpose==='SALE'?{rentPeriod:null}:{}),...initial.editor?.content,
  }));
  const [busy,setBusy] = useState(false);
  const [uploading,setUploading] = useState(false);
  const [feedback,setFeedback] = useState('');
  const [failed,setFailed] = useState(false);
  const location = content.location??emptyLocation;
  const editing = listing.editor?.state==='EDITING'&&editable.includes(listing.status);
  const category = propertyCategories.find(item=>item.metadata.id===listing.categoryId);
  const resultActions = /** @type {Action[]} */ ([]);
  if (!editing&&editable.includes(listing.status)&&listing.editor?.state!=='SUBMITTED') resultActions.push('EDIT');
  if (listing.status==='PUBLISHED') resultActions.push(listing.purpose==='SALE'?'SOLD':'RENTED');
  if (listing.status==='EXPIRED'&&listing.liveRevisionId) resultActions.push('RENEW');
  if (listing.status==='RENTED') resultActions.push('RELIST');
  if (editing&&listing.liveRevisionId) resultActions.push('CANCEL_EDIT');
  if (withdrawable.includes(listing.status)) resultActions.push('WITHDRAW');

  /** @param {Partial<Content>} patch */
  function change(patch) { setContent(current=>({...current,...patch})); }

  /** @param {{status:number,data:unknown}|null} result */
  function error(result) {
    const data = /** @type {{code?:string}|undefined} */ (result?.data);
    setFailed(true);
    if (data?.code==='INVALID_CATEGORY_DETAILS' || data?.code==='INVALID_AMENITIES') {
      setStep(3);
      setFeedback(t.invalidDetails);
      return;
    }
    setFeedback(result?.status===409?t.conflict:data?.code==='INVALID_LOCATION_HIERARCHY'?t.invalidLocation:
      data?.code?.includes('PHOTO')?t.photoError:result?.status===400||!result?t.invalid:t.error);
  }

  /** @param {number} destination @param {boolean} submit */
  async function save(destination,submit=false) {
    if(!listing.editor||!editing||uploading||busy) return;
    setBusy(true);setFailed(false);setFeedback('');
    try {
      if (submit) {
        const parsed = listingContent.safeParse(content);
        if (!parsed.success) {
          const field = parsed.error.issues[0]?.path[0];
          if (typeof field === 'string' && Object.hasOwn(validationSteps,field)) {
            const [invalidStep,label] = validationSteps[/** @type {keyof typeof validationSteps} */ (field)];
            setStep(invalidStep);
            setFailed(true);
            setFeedback(t.invalidField.replace('{field}',t[label]));
          } else error(null);
          return;
        }
        if (!photos.length) {
          setStep(5);
          setFailed(true);
          setFeedback(t.photoError);
          return;
        }
      }
      const cleanLocation = listingLocation.safeParse(location);
      if (step===2&&!cleanLocation.success&&destination>2) {setFailed(true);setFeedback(t.invalidLocation);return;}
      const result = await saveDraft(listing.id,{version:listing.version,revisionId:listing.editor.id,
        photos,content:{...content,location:cleanLocation.success?cleanLocation.data:undefined}});
      if(result?.status!==200){error(result);return;}
      setListing(result.data);
      if(submit){
        const moved = await moveListing(listing.id,{version:result.data.version,action:'SUBMIT'});
        if(moved?.status!==201){error(moved);return;}
        router.push('/'+locale+'/lister/dashboard');
      } else {
        setStep(destination);
        setFeedback(t.saved);
      }
    } finally {setBusy(false);}
  }

  /** @param {Action} action */
  async function transition(action) {
    setBusy(true);setFeedback('');setFailed(false);
    try {
      const changed = await moveListing(listing.id,{version:listing.version,action});
      if(changed?.status!==201){error(changed);return;}
      setListing(changed.data);
      setPhotos(changed.data.editor?.photos??[]);
      setContent({attributes:{},amenities:[],payment:'CASH',...(initial.purpose==='SALE'?{rentPeriod:null}:{}),...changed.data.editor?.content});
      if(action==='EDIT') setStep(2);
    } finally {setBusy(false);}
  }

  return <>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-3xl font-bold">{content.title||t.EDIT}</h1><p className="text-[var(--muted-foreground)]">{listing.ref} · {t[listing.status]}</p></div>
      {listing.status==='PUBLISHED'&&<Link className={buttonClasses({variant:'outline'})} href={'/'+locale+'/property/'+listing.ref}>{t.public}</Link>}
    </header>
    {listing.editor?.reason&&<p role="status" className="rounded-xl border p-4">{listing.editor.reason}</p>}
    {listing.editor?.state==='SUBMITTED'&&<Card className="grid gap-4 p-5 sm:p-7">
      <h2 className="text-2xl font-bold">{t.privatePreview}</h2>
      <p className="whitespace-pre-line">{content.description}</p>
      <Photos t={t} listing={listing} photos={photos} onChange={setPhotos} disabled onBusy={setUploading} readOnly/>
    </Card>}
    {editing&&<>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {steps.map((key,index)=><li key={key}>
          <Button className="w-full" aria-current={step===index+1?'step':undefined} variant={step===index+1?'primary':'outline'}
            disabled={busy||uploading||step===index+1} onClick={()=>void save(index+1)}>{index+1}. {t[key]}</Button>
        </li>)}
      </ol>
      <Card className="grid gap-5 p-5 sm:p-7">
        <h2 className="text-2xl font-bold">{t[steps[step-1]]}</h2>
        {step===1&&<p>{t[listing.purpose]} · {locale==='ar'?category?.metadata.nameAr:category?.metadata.nameEn}</p>}
        {step===2&&<LocationFields locale={locale} t={t} governorates={governorates} location={location} setLocation={value=>change({location:value})}/>}
        {step===3&&<DetailFields locale={locale} t={t} listing={listing} content={content} change={change} attributes={attributes}/>}
        {step===4&&<PriceFields t={t} listing={listing} content={content} change={change}/>}
        {step===5&&<Photos t={t} listing={listing} photos={photos} onChange={setPhotos} disabled={busy} onBusy={setUploading}/>}
        {step===6&&<>
          <p className="text-sm text-[var(--muted-foreground)]">{t.copyHelp}</p>
          <Field label={t.title}><input className={inputClass} maxLength={120} value={content.title??''} onChange={e=>change({title:e.target.value||undefined})}/></Field>
          <Field label={t.titleEn}><input className={inputClass} dir="ltr" lang="en" maxLength={120} value={content.titleEn??''} onChange={e=>change({titleEn:e.target.value||undefined})}/></Field>
          <Field label={t.description}><textarea className={inputClass} maxLength={5000} rows={5} value={content.description??''} onChange={e=>change({description:e.target.value||undefined})}/></Field>
          <p className="text-sm tabular-nums">{content.description?.length??0} / 5000</p>
        </>}
        {step===7&&<>
          <p>{t.reviewHint}</p>
          <strong>{content.title}</strong>
          <p>{content.description}</p>
          <p>{t[listing.purpose]} · {content.priceEgp} · {t.photos} {photos.length}</p>
        </>}
        <div className="flex flex-wrap gap-2">
          {step>1&&<Button disabled={busy||uploading} variant="outline" onClick={()=>void save(step-1)}>{t.previous}</Button>}
          <Button disabled={busy||uploading} variant="outline" onClick={()=>void save(step)}>{t.save}</Button>
          {step<7
            ? <Button disabled={busy||uploading} onClick={()=>void save(step+1)}>{t.next}</Button>
            : <Button disabled={busy||uploading} onClick={()=>void save(step,true)}>{t.submit}</Button>}
        </div>
      </Card>
    </>}
    <p aria-live="polite" className={failed?'text-[var(--status-rejected-fg)]':'text-[var(--muted-foreground)]'}>{busy?t.loading:feedback}</p>
    {resultActions.length>0&&<div className="flex flex-wrap gap-2">
      {resultActions.map(action=><Button key={action} disabled={busy||uploading} variant={action==='WITHDRAW'?'destructive':'outline'}
        onClick={()=>{if(action!=='WITHDRAW'||window.confirm(t.WITHDRAW))void transition(action);}}>
        {t[/** @type {'EDIT'|'RENEW'|'RELIST'|'WITHDRAW'|'SOLD'|'RENTED'|'CANCEL_EDIT'} */ (action)]}
      </Button>)}
    </div>}
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">{t.history}</summary>
      <ul className="mt-3 grid gap-2 text-sm">
        {listing.history.filter(event=>event.fromStatus!==event.toStatus||event.reason).map(event=><li key={event.version}>
          <time dateTime={event.occurredAt}>{new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'Africa/Cairo'}).format(new Date(event.occurredAt))}</time>
          {' · '}{t[event.toStatus]}{event.reason&&' · '+event.reason}
        </li>)}
      </ul>
    </details>
  </>;
}
