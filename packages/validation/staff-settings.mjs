import {z} from 'zod';
import {normalizeArabicText} from './search.mjs';

const labels=z.object({nameAr:z.string(),nameEn:z.string(),id:z.number().int(),active:z.boolean(),order:z.number().int()});
const purpose=z.enum(['SALE','RENT']);
const purposes=z.array(purpose).min(1).max(2).refine(values=>new Set(values).size===values.length);
export const taxonomyEntry=labels.extend({kind:z.enum(['category','amenity']),purposes:purposes.nullable()});
export const taxonomyEntries=z.array(taxonomyEntry);
export const taxonomyUpdate=z.strictObject({active:z.boolean(),order:z.number().int().min(0).max(1000),purposes:purposes.optional()});
export const taxonomyId=z.coerce.number().int().min(1).max(32767);
export const synonymTerm=z.string().trim().min(1).max(80).transform(normalizeArabicText).refine(value=>Boolean(value));
export const synonymValues=z.strictObject({values:z.array(synonymTerm).min(1).max(15)});
export const synonymItem=z.object({term:z.string(),values:z.array(z.string())});
export const synonymPage=z.object({items:z.array(synonymItem),next:z.string().nullable()});
export const toolsResult=z.object({accepted:z.literal(true)});
export const queueOverview=z.object({pending:z.array(z.object({event:z.string(),count:z.number().int()}))});
