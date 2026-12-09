'use server';
import {actOnProperty, completePropertyPhoto, createProperty, createPropertyPhoto, editProperty,
  getCities, getCompounds, getDistricts, getProperty, getPropertyPhotoPreview} from '@makani/api-client';
import {editListing, listingCursor, listingStart, ownerTransition, photoIntent, referenceId, referenceSlug} from '@makani/validation';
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
  if (!listingCursor.safeParse(id).success || !parsed.success) return null;
  return mutate(options => editProperty(encodeURIComponent(id),parsed.data,options));
}

/** @param {string} id @param {unknown} input */
export async function moveListing(id,input) {
  const parsed = ownerTransition.safeParse(input);
  if (!listingCursor.safeParse(id).success || !parsed.success) return null;
  return mutate(options => actOnProperty(encodeURIComponent(id),parsed.data,options));
}

/** @param {string} id @param {unknown} input */
export async function beginPhoto(id,input) {
  const parsed = photoIntent.safeParse(input);
  if (!listingCursor.safeParse(id).success || !parsed.success) return null;
  return mutate(options => createPropertyPhoto(encodeURIComponent(id),parsed.data,options));
}

/** @param {string} id @param {string} mediaId */
export async function finishPhoto(id,mediaId) {
  if (!listingCursor.safeParse(id).success || !listingCursor.safeParse(mediaId).success) return null;
  return mutate(options => completePropertyPhoto(encodeURIComponent(id),encodeURIComponent(mediaId),options));
}

/** @param {string} id */
export async function refreshPhotos(id) {
  if (!listingCursor.safeParse(id).success) return null;
  const listing = await mutate(options => getProperty(encodeURIComponent(id),options));
  if (listing?.status !== 200) return null;
  const previews = await Promise.all(listing.data.media.filter(item => item.status === 'READY').map(async item => {
    const response = await mutate(options => getPropertyPhotoPreview(item.id,options));
    return [item.id,response?.status === 200 ? response.data.url : undefined];
  }));
  return {media:listing.data.media,previews:Object.fromEntries(previews)};
}

/** @param {string} governorate @param {number | undefined} city */
export async function locationChildren(governorate,city) {
  if (!referenceSlug.safeParse(governorate).success) return {cities:[],districts:[],compounds:[]};
  const cityId = referenceId.safeParse(city);
  const [cities,districts,compounds] = await Promise.all([
    getCities(encodeURIComponent(governorate),apiOptions).catch(()=>null),
    cityId.success ? getDistricts(encodeURIComponent(String(cityId.data)),apiOptions).catch(()=>null) : null,
    cityId.success ? getCompounds(encodeURIComponent(String(cityId.data)),apiOptions).catch(()=>null) : null,
  ]);
  return {cities:cities?.status === 200 ? cities.data : [],districts:districts?.status === 200 ? districts.data : [],
    compounds:compounds?.status === 200 ? compounds.data : []};
}
