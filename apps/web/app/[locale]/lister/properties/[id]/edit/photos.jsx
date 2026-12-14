'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button} from '@makani/ui/components/button';
import {beginPhoto,finishPhoto,refreshPhotos} from '../../../actions.mjs';
import {inputClass} from './fields.jsx';

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {import('../../../frame.jsx').Copy} Copy */

/** @param {{t:Copy,listing:Listing,photos:string[],onChange:(photos:string[])=>void,disabled:boolean,onBusy:(busy:boolean)=>void,readOnly?:boolean}} props */
export default function Photos({t,listing,photos,onChange,disabled,onBusy,readOnly=false}) {
  const [media,setMedia] = useState(listing.media);
  const [previews,setPreviews] = useState(/** @type {Record<string,string|undefined>} */ ({}));
  const [drag,setDrag] = useState(/** @type {string|null} */ (null));
  const [uploading,setUploading] = useState(false);
  const [error,setError] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const result = await refreshPhotos(listing.id);
      if (result && mountedRef.current) {
        setMedia(result.media);
        setPreviews(result.previews);
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [listing.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const pending = !readOnly && photos.some(id=>!media.some(item=>item.id===id&&!['INTENT','UPLOADED'].includes(item.status)));
  useEffect(()=>{
    if (!pending) return;
    const timer = window.setInterval(()=>{void refresh();},2500);
    return ()=>window.clearInterval(timer);
  },[refresh,pending]);

  /** @param {File} file @param {string} revisionId */
  async function upload(file,revisionId) {
    const bytes = await file.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const sha256 = Array.from(hash,value=>value.toString(16).padStart(2,'0')).join('');
    const mime = /\.heic$/i.test(file.name) ? 'image/heic' : file.type;
    const intent = await beginPhoto(listing.id,{revisionId,mime,bytes:file.size,sha256});
    if(intent?.status!==201) throw new Error('Intent failed');
    const {mediaId,presignedPutUrl,requiredHeaders} = intent.data;
    const put = await fetch(presignedPutUrl,{method:'PUT',headers:requiredHeaders,body:file,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!put.ok) throw new Error('Upload failed');
    const complete = await finishPhoto(listing.id,mediaId);
    if(complete?.status!==201) throw new Error('Completion failed');
    return mediaId;
  }

  /** @param {string} id @param {number} to */
  function move(id,to) {
    const next = photos.filter(value=>value!==id);
    next.splice(to,0,id);
    onChange(next);
  }

  return <div className="grid gap-4">
    {!readOnly&&<label className="block min-w-0 font-semibold">{t.photos}
      <input className={inputClass} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,.heic" disabled={uploading||disabled}
        onChange={async event=>{
          const files = Array.from(event.currentTarget.files??[]);
          event.currentTarget.value='';
          if(!files.length || !listing.editor) return;
          if(files.length + photos.length > 20) {setError(true);return;}
          setUploading(true);onBusy(true);setError(false);
          try {
            const revisionId = listing.editor.id;
            const outcomes = await Promise.allSettled(files.map(file=>upload(file,revisionId)));
            const added = outcomes.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
            onChange([...photos,...added]);
            setError(added.length!==outcomes.length);
            await refresh();
          } finally {setUploading(false);onBusy(false);}
        }}/>
    </label>}
    {!readOnly&&<p className="text-sm text-[var(--muted-foreground)]">{t.moveHelp}</p>}
    {uploading&&<p role="status">{t.uploading}</p>}
    {error&&<p role="alert">{t.photoError}</p>}
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map((id,index)=>{
        const state = media.find(item=>item.id===id)?.status;
        return <li key={id} className="grid gap-2 rounded-xl border p-3" draggable={!disabled&&!uploading}
          onDragStart={()=>setDrag(id)} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(drag&&drag!==id)move(drag,index);setDrag(null);}}>
          {previews[id]&&<img src={previews[id]} alt={t.photo+' '+(index+1)} referrerPolicy="no-referrer" className="aspect-[4/3] w-full rounded-lg object-cover"/>}
          <p aria-live="polite">{index===0?t.cover:t.photo+' '+(index+1)} · {state?t[state]:t.UPLOADED}</p>
          {!readOnly&&<div className="flex flex-wrap gap-1">
            <Button variant="outline" size="sm" disabled={index===0||disabled||uploading} onClick={()=>move(id,index-1)}>{t.earlier}</Button>
            <Button variant="outline" size="sm" disabled={index===photos.length-1||disabled||uploading} onClick={()=>move(id,index+1)}>{t.later}</Button>
            <Button variant="ghost" size="sm" disabled={disabled||uploading} onClick={()=>onChange(photos.filter(value=>value!==id))}>{t.remove}</Button>
          </div>}
        </li>;
      })}
    </ol>
    {!photos.length&&<p>{t.noPhotos}</p>}
    {!readOnly&&<Button className="justify-self-start" variant="outline" onClick={()=>void refresh()}>{t.refresh}</Button>}
  </div>;
}
