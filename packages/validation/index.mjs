import {z} from 'zod';
export * from './categories.mjs';
export * from './reference.mjs';
export * from './identity.mjs';
export * from './search.mjs';
export const healthResponse = z.object({status:z.literal('ok')});
export * from './property.mjs';
export * from './property-public.mjs';
export * from './engagement.mjs';
