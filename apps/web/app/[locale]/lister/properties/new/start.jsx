'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {startDraft} from '../../actions.mjs';

/** @param {{locale:string,t:import('../../frame.jsx').Copy,categories:import('@makani/api-client').GetCategories200Item[]}} props */
export default function Start({locale,t,categories}) {
  const router = useRouter();
  const key = useRef('');
  const [purpose,setPurpose] = useState(/** @type {'SALE'|'RENT'} */ ('SALE'));
  const [category,setCategory] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  return <Card className="grid gap-6 p-6">
    <h1 className="text-3xl font-bold">{t.new}</h1>
    <form className="grid gap-5" onSubmit={async event=>{
      event.preventDefault();
      setBusy(true);
      setError(false);
      key.current ||= crypto.randomUUID();
      const result = await startDraft({purpose,categoryId:category},key.current);
      if (result?.status === 201) router.push('/'+locale+'/lister/properties/'+result.data.id+'/edit?step=2');
      else { setBusy(false); setError(true); }
    }}>
      <fieldset className="flex gap-4">
        <legend className="mb-2 font-semibold">{t.purpose}</legend>
        {(['SALE','RENT']).map(value=><label key={value} className="rounded-lg border p-3">
          <input type="radio" name="purpose" value={value} checked={purpose===value} onChange={()=>{
            setPurpose(/** @type {'SALE'|'RENT'} */ (value)); setCategory(0); key.current='';
          }} /> {t[/** @type {'SALE'|'RENT'} */ (value)]}
        </label>)}
      </fieldset>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-2 font-semibold">{t.category}</legend>
        {categories.filter(item=>item.allowedPurposes.includes(purpose)).map(item=><label key={item.id} className="rounded-lg border p-3">
          <input type="radio" name="category" checked={category===item.id} required onChange={()=>{setCategory(item.id);key.current='';}} /> {locale==='ar'?item.nameAr:item.nameEn}
        </label>)}
      </fieldset>
      {error&&<p role="alert">{t.error}</p>}
      <Button type="submit" disabled={busy||!category} className="justify-self-start">{busy?t.loading:t.next}</Button>
    </form>
  </Card>;
}
