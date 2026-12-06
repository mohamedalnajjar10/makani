import {z} from 'zod';

/** @param {string} value */
export function normalizeLocation(value) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/ى/gu, 'ي')
    .replace(/ؤ/gu, 'و').replace(/ئ/gu, 'ي')
    .replace(/[٠-٩]/gu, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export const referenceSlug = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const referenceId = z.coerce.number().int().positive().max(2147483647);
export const referenceSearch = z.string().trim().min(2).max(100);
export const referencePath = z.string().max(403).regex(/^[a-z0-9-]+(?:\/[a-z0-9-]+){0,3}$/);
const referenceRow = z.object({id: z.number().int(), slug: z.string(), nameAr: z.string(), nameEn: z.string()});
const position = z.object({latitude: z.number(), longitude: z.number()}).nullable();
export const locationRow = referenceRow.extend({center: position});
export const locationList = z.array(locationRow);
export const locationMatch = locationRow.extend({
  type: z.enum(['GOVERNORATE', 'CITY', 'DISTRICT', 'COMPOUND']),
});
export const locationMatches = z.array(locationMatch);
export const categoriesResponse = z.array(referenceRow.extend({
  groupId: z.number().int(), version: z.number().int(), icon: z.string(),
  allowedPurposes: z.array(z.enum(['SALE', 'RENT'])),
  allowedRentPeriods: z.array(z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'])),
}));
export const amenitiesResponse = z.array(referenceRow.extend({categoryIds: z.array(z.number().int())}));
const jsonSchema = z.looseObject({type: z.string()});
export const attributesResponse = z.object({version: z.number().int(), draft: jsonSchema,
  sale: jsonSchema, rent: jsonSchema});

const locationBase = {slug: referenceSlug, nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120), active: z.boolean(),
  center: z.object({latitude: z.number().min(22).max(31.7), longitude: z.number().min(24.7).max(37)}).nullable()};
const parentId = z.number().int().positive().max(2147483647);
export const locationKind = z.enum(['governorate', 'city', 'district', 'compound']);
export const adminLocationInput = z.discriminatedUnion('kind', [
  z.strictObject({...locationBase, kind: z.literal('governorate'), sortOrder: z.number().int().nonnegative().max(32767)}),
  z.strictObject({...locationBase, kind: z.literal('city'), parentId: parentId.max(32767)}),
  z.strictObject({...locationBase, kind: z.literal('district'), parentId}),
  z.strictObject({...locationBase, kind: z.literal('compound'), parentId, districtId: parentId.nullable().optional()}),
]);
export const adminLocationResult = z.object({...locationBase, kind: locationKind, id: parentId});
