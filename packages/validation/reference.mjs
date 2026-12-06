import {z} from 'zod';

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
