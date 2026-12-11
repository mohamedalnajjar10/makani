import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {getPropertyPhotoPreview,getPropertyReview,listPropertyPublisherHistory} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {staffOptions} from '../../commerce/session.mjs';
import {updateReview} from '../actions.mjs';
import curation from '@makani/i18n/location-curation.json';
import {StaffLocationMap} from '../../../../components/staff-location-map.jsx';
import {ReviewShortcuts} from '../shortcuts.jsx';

/** @param {{params:Promise<{locale:string,id:string}>,searchParams:Promise<{error?:string,leased?:string}>}} props */
export default async function ReviewPage({params,searchParams}) {
  const {locale,id}=await params;
  if((locale!=='ar'&&locale!=='en')||!viewingId.safeParse(id).success) notFound();
  const options=await staffOptions();
  const result=await getPropertyReview(id,options).catch(()=>null);
  if(result?.status===401||result?.status===403) redirect(`/${locale}/commerce`);
  if(result?.status!==200||!result.data.editor) notFound();
  const row=result.data, editor=result.data.editor, labels=copy[locale], {error,leased}=await searchParams;
  const action=updateReview.bind(null,locale,id,editor.id,row.version);
  const [urls,publisher]=await Promise.all([
    Promise.all(editor.photos.map(async mediaId=>({mediaId,response:await getPropertyPhotoPreview(mediaId,options).catch(()=>null)}))),
    listPropertyPublisherHistory(id,options).catch(()=>null),
  ]);
  const location=editor.content?.location;
  return <main className="mx-auto grid max-w-6xl gap-5 p-6">
    <Link className="w-fit underline" href={`/${locale}/moderation`}>{labels.moderation}</Link>
    <h1 className="text-2xl font-bold">{row.ref} · {editor.content?.title}</h1>
    {error&&<p role="alert">{common[locale].error}</p>}
    {leased&&<p role="status">{common[locale].saved}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="grid content-start gap-3 p-5">
        <p>{editor.content?.description}</p>
        {editor.content?.priceEgp&&<p>{new Intl.NumberFormat(locale,{style:'currency',currency:'EGP'}).format(BigInt(editor.content.priceEgp))}</p>}
        {location&&<p>{labels.location} · {[location.governorateId,location.cityId,location.districtId,location.compoundId].filter(Boolean).join(' / ')}</p>}
        {location?.pin&&<StaffLocationMap label={labels.location} lat={location.pin.lat} lng={location.pin.lng} />}
        <h2 className="font-semibold">{curation[locale].publisher}</h2>
        {publisher?.status===200&&publisher.data.length?<ul className="grid gap-2">{publisher.data.map(item=><li key={item.ref+':'+item.occurredAt}>
          {item.ref} · {new Intl.DateTimeFormat(locale,{dateStyle:'short',timeZone:'Africa/Cairo'}).format(new Date(item.occurredAt))} ·
          {item.decision==='APPROVE'?labels.publish:item.decision==='REJECT'?labels.reject:labels.changes}
        </li>)}</ul>:<p>{common[locale].none}</p>}
        <h2 className="font-semibold">{labels.history}</h2>
        <ol className="grid gap-2">{row.history.map(entry=><li key={entry.version}>{entry.occurredAt} · {entry.action}{entry.reason&&` · ${entry.reason}`}</li>)}</ol>
      </Card>
      <Card className="grid gap-4 p-5">
        <h2 className="font-semibold">{labels.photos}</h2>
        {urls.map(({mediaId,response})=>response?.status===200&&<div key={mediaId} className="grid gap-2">
          <img src={response.data.url} alt={labels.photo} className="h-40 w-full rounded-md object-cover" />
          <form action={action} className="flex flex-wrap gap-2">
            <input type="hidden" name="mediaId" value={mediaId} />
            <input name="reason" className="rounded border p-2" aria-label={labels.reason} required maxLength={240} />
            <button type="submit" name="action" value="revoke" className={buttonClasses({variant:'outline'})}>{labels.revoke}</button>
          </form>
        </div>)}
      </Card>
    </div>
    <ReviewShortcuts action={action}>
      <label className="grid gap-1">{labels.reason}<textarea name="reason" className="rounded border p-2" maxLength={240} /></label>
      <label className="grid gap-1">{curation[locale].decisionPreset}<select name="preset" className="rounded border p-2">
        <option value="" />
        {/** @type {const} */ (['presetDuplicate','presetMissing','presetLocation']).map(preset=><option key={preset} value={curation[locale][preset]}>
          {curation[locale][preset]}
        </option>)}
      </select></label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="action" value="lock" className={buttonClasses({variant:'outline'})}>{labels.lock}</button>
        <button type="submit" name="action" value="APPROVE" className={buttonClasses()}>{labels.publish}</button>
        <button type="submit" name="action" value="REJECT" className={buttonClasses({variant:'outline'})}>{labels.reject}</button>
        <button type="submit" name="action" value="REQUEST_CHANGES" className={buttonClasses({variant:'secondary'})}>{labels.changes}</button>
      </div>
    </ReviewShortcuts>
  </main>;
}
