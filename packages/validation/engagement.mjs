import {z} from 'zod';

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
