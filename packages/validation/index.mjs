import {z} from 'zod';
export * from './categories.mjs';
export * from './reference.mjs';
export const healthResponse = z.object({status:z.literal('ok')});
