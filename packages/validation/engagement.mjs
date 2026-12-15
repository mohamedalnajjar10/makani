import {z} from 'zod';
import {egyptPhoneE164} from './phone.mjs';
import {phoneChallengeInput} from './identity.mjs';
import {listingRef} from './property.mjs';
import {searchPropertiesQuery} from './search.mjs';

export const favoritePropertyId = z.uuid();
export const favoriteCursor = z.uuid().optional();
export const favoriteState = z.object({saved: z.boolean()});
export const favoritePage = z.object({
  items: z.array(z.object({
    propertyId: favoritePropertyId,
    ref: z.string(),
    title: z.string(),
  })),
  next: z.uuid().nullable(),
});

export const savedSearchFilters = searchPropertiesQuery.omit({sort: true, page: true, limit: true}).strict();
export const savedSearchId = z.uuid();
export const savedSearchKey = z.string().min(1).max(128);
export const savedSearchSettings = z.strictObject({
  name: z.string().trim().min(1).max(80),
  filters: savedSearchFilters,
  locale: z.enum(['ar', 'en']),
  frequency: z.enum(['INSTANT', 'DAILY']),
  notifyPriceDrops: z.boolean(),
  active: z.boolean(),
});
export const savedSearchPatch = savedSearchSettings.partial().refine(value => Object.keys(value).length > 0);
export const savedSearchResponse = savedSearchSettings.extend({
  id: savedSearchId,
  createdAt: z.iso.datetime(),
});
export const savedSearchPage = z.object({
  items: z.array(savedSearchResponse),
  next: savedSearchId.nullable(),
});

export const contactInput = z.strictObject({
  channel: z.enum(['PHONE', 'WHATSAPP']),
  turnstile: phoneChallengeInput.shape.turnstile,
});
export const contactResponse = z.object({phone: egyptPhoneE164, ref: listingRef});
