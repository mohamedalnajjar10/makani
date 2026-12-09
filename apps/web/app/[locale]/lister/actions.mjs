'use server';
import {actOnProperty, completePropertyPhoto, createProperty, createPropertyPhoto, editProperty,
  getCities, getCompounds, getDistricts, getProperty, getPropertyPhotoPreview} from '@makani/api-client';
import {editListing, listingStart, ownerTransition, photoIntent} from '@makani/validation';
import {apiOptions, authenticatedOptions, protectOrigin, renew} from '../account/session.mjs';

/** @template {{status:number}} T @param {(options: Awaited<ReturnType<typeof authenticatedOptions>>) => Promise<T>} operation */
async function mutate(operation) {
  if (!await protectOrigin()) return null;
  try {
    let result = await operation(await authenticatedOptions());
    if (result.status === 401 && await renew()) {
      result = await operation(await authenticatedOptions());
    }
    return result;
  } catch {
    return null;
  }
}

/** @param {unknown} input @param {string} key */
export async function startDraft(input,key) {
  const parsed = listingStart.safeParse(input);
  if (!parsed.success) return null;
  return mutate(async options => {
    options.headers.set('Idempotency-Key',key);
    return createProperty(parsed.data,options);
  });
}

/** @param {string} id @param {unknown} input */
export async function saveDraft(id,input) {
  const parsed = editListing.safeParse(input);
  if (!parsed.success) return null;
  return mutate(options => editProperty(id,parsed.data,options));
}

/** @param {string} id @param {unknown} input */
export async function moveListing(id,input) {
  const parsed = ownerTransition.safeParse(input);
  if (!parsed.success) return null;
  return mutate(options => actOnProperty(id,parsed.data,options));
}

/** @param {string} id @param {unknown} input */
export async function beginPhoto(id,input) {
  const parsed = photoIntent.safeParse(input);
  if (!parsed.success) return null;
  return mutate(options => createPropertyPhoto(id,parsed.data,options));
}

/** @param {string} id @param {string} mediaId */
export async function finishPhoto(id,mediaId) {
  return mutate(options => completePropertyPhoto(id,mediaId,options));
}

/** @param {string} id */
export async function refreshPhotos(id) {
  const listing = await mutate(options => getProperty(id,options));
  if (listing?.status !== 200) return null;
  const previews = await Promise.all(listing.data.media.filter(item => item.status === 'READY').map(async item => {
    const response = await mutate(options => getPropertyPhotoPreview(item.id,options));
    return [item.id,response?.status === 200 ? response.data.url : undefined];
  }));
  return {media:listing.data.media,previews:Object.fromEntries(previews)};
}

/** @param {string} governorate @param {number | undefined} city */
export async function locationChildren(governorate,city) {
  if (!/^[a-z0-9-]{1,100}$/.test(governorate)) return {cities:[],districts:[],compounds:[]};
  const [cities,districts,compounds] = await Promise.all([
    getCities(governorate,apiOptions).catch(()=>null),
    city ? getDistricts(String(city),apiOptions).catch(()=>null) : null,
    city ? getCompounds(String(city),apiOptions).catch(()=>null) : null,
  ]);
  return {cities:cities?.status === 200 ? cities.data : [],districts:districts?.status === 200 ? districts.data : [],
    compounds:compounds?.status === 200 ? compounds.data : []};
}
