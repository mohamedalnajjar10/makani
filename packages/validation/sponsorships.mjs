import {z} from 'zod';
import {referenceId} from './reference.mjs';
const nullableId=referenceId.nullable();
const https=z.url().refine(value=>new URL(value).protocol==='https:');
const instant=z.iso.datetime({offset:true});
export const sponsorType=z.enum(['HOME_BANNER','AREA_FEATURED','CATEGORY_SPONSOR']);
export const sponsorInput=z.strictObject({type:sponsorType,gov:nullableId,city:nullableId,district:nullableId,category:nullableId,
  nameAr:z.string().trim().min(1).max(120),nameEn:z.string().trim().min(1).max(120),
  imageUrl:https,targetUrl:https,startsAt:instant,endsAt:instant,priority:z.number().int().min(0).max(100),active:z.boolean(),
}).refine(row=>Date.parse(row.endsAt)>Date.parse(row.startsAt) && (
  (row.type==='HOME_BANNER' && row.gov===null && row.city===null && row.district===null && row.category===null) ||
  (row.type==='AREA_FEATURED' && (row.city!==null || row.district!==null) && row.category===null) ||
  (row.type==='CATEGORY_SPONSOR' && row.city!==null && row.category!==null)
));
export const sponsorSlot=z.object({id:z.uuid(),type:sponsorType,gov:nullableId,city:nullableId,district:nullableId,category:nullableId,
  nameAr:z.string(),nameEn:z.string(),imageUrl:https,targetUrl:https,startsAt:instant,endsAt:instant,priority:z.number().int(),active:z.boolean(),
});
export const sponsorQuery=z.object({gov:referenceId.optional(),city:referenceId.optional(),district:referenceId.optional(),category:referenceId.optional()});
export const sponsorAdminPage=z.object({items:z.array(sponsorSlot.extend({
  impressions:z.number().int(),clicks:z.number().int(),
})),next:z.uuid().nullable()});
export const sponsorInteraction=z.strictObject({actionId:z.uuid()});
export const sponsorRecorded=z.object({recorded:z.literal(true)});
