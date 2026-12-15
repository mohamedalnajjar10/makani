'use client';

import {useEffect,useRef} from 'react';
import copy from '@makani/i18n/sponsors.json';
import {linkClasses} from '@makani/ui/components/link';
import {recordSponsor} from './actions.mjs';

/** @typedef {import('@makani/api-client').ListPublicSponsors200Item} Slot */

/** @param {{slot:Slot,locale:'ar'|'en'}} props */
function SponsorCard({slot,locale}) {
  const surface=useRef(/** @type {HTMLAnchorElement|null} */ (null));
  const visited=useRef(false);
  useEffect(()=>{
    if(!surface.current||visited.current) return;
    const observer=new IntersectionObserver(([item])=>{
      if(!item?.isIntersecting||visited.current) return;
      visited.current=true;
      void recordSponsor(slot.id,crypto.randomUUID(),'impression');
      observer.disconnect();
    },{threshold:0.5});
    observer.observe(surface.current);
    return ()=>observer.disconnect();
  },[slot.id]);
  const label=locale==='ar'?slot.nameAr:slot.nameEn;
  return (
    <a
      ref={surface}
      className={linkClasses({variant: 'cardSurface', className: 'grid overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)]'})}
      href={slot.targetUrl}
      target="_blank"
      rel="sponsored noopener noreferrer"
      onClick={()=>void recordSponsor(slot.id,crypto.randomUUID(),'click')}
    >
      <img src={slot.imageUrl} alt="" className="h-36 w-full object-cover" loading="lazy" />
      <div className="flex items-center justify-between gap-3 p-3">
        <span className="font-semibold">{label}</span>
        <span className="text-sm">{copy[locale].sponsored}</span>
      </div>
    </a>
  );
}

/** @param {{slots:Slot[],locale:'ar'|'en'}} props */
export function SponsorCards({slots,locale}) {
  if(!slots.length) return null;
  return <aside aria-label={copy[locale].sponsored} className="grid gap-4 sm:grid-cols-2">
    {slots.map(slot=><SponsorCard key={slot.id} slot={slot} locale={locale} />)}
  </aside>;
}
