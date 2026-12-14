'use server';

import {recordSponsorClick,recordSponsorImpression} from '@makani/api-client';
import {sponsorInteraction,viewingId} from '@makani/validation';
import {apiOptions,forwardedHeaders,protectOrigin} from '../account/session.mjs';

/** @param {string} slot @param {string} id @param {'impression'|'click'} kind */
export async function recordSponsor(slot,id,kind) {
  const input=sponsorInteraction.safeParse({actionId:id});
  if(!input.success||!viewingId.safeParse(slot).success||!(await protectOrigin())) return;
  const event=kind==='impression'?recordSponsorImpression:recordSponsorClick;
  await event(slot,input.data,{...apiOptions,headers:await forwardedHeaders()}).catch(()=>null);
}
