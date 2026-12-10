import {z} from 'zod';
const id=z.uuid();
export const reportReason=z.enum(['FAKE','WRONG_PRICE','WRONG_LOCATION','DUPLICATE','ALREADY_TAKEN','SCAM','OFFENSIVE','PRIVACY','OTHER']);
export const reportInput=z.strictObject({reason:reportReason,mediaId:id.optional(),details:z.string().trim().max(500).optional()});
export const reportReceipt=z.object({id,status:z.enum(['OPEN','RESOLVED'])});
export const reportDecision=z.strictObject({action:z.enum(['HIDE','WARN','BAN','DISMISS']),note:z.string().trim().min(1).max(240)});
export const reportGroups=z.object({items:z.array(z.object({propertyId:id,ref:z.string(),count:z.number().int(),
  reports:z.array(z.object({id,reason:reportReason,details:z.string().nullable(),mediaId:id.nullable()})),
})),next:id.nullable()});
export const leadInput=z.strictObject({actionId:id,type:z.enum(['CALL_CLICK','WHATSAPP_CLICK','SHARE'])});
export const leadReceipt=z.object({accepted:z.literal(true)});
export const leadStats=z.object({items:z.array(z.object({propertyId:id,ref:z.string(),phoneReveals:z.number().int(),
  callClicks:z.number().int(),whatsAppClicks:z.number().int(),viewings:z.number().int(),shares:z.number().int()})),next:id.nullable()});
