import {z} from 'zod';

import {phoneChallengeInput} from './identity.mjs';
import {egpPrice} from './property-public.mjs';
import {referenceSlug, referenceId} from './reference.mjs';

export const freeListingSlots=2;
const id=z.uuid();
export const planCode=z.string().regex(/^[A-Z][A-Z0-9_]{1,38}[A-Z0-9]$/);
export const planRequestDecline=z.strictObject({reason:z.string().trim().min(1).max(240)});
export const plan = z.object({
  id, code:planCode, nameAr:z.string(), nameEn:z.string(), displayPriceEgp:z.union([egpPrice,z.literal('0')]).nullable(),
  durationDays:z.number().int(), listingSlots:z.number().int(), featureDays:z.number().int(),
  refreshCredits:z.number().int(), includesVerifiedBadge:z.boolean(),
});
export const planCatalog=z.array(plan);
export const planRequestInput=z.strictObject({
  planId:id, propertyId:id.optional(), phone:phoneChallengeInput.shape.phone,
  agency:z.string().trim().max(120).optional(), note:z.string().trim().max(500).optional(),
});
export const planRequest=z.object({id, userId:id, planId:id, propertyId:id.nullable(), status:z.enum(['NEW','ACTIVATED','DECLINED']),
  createdAt:z.iso.datetime(), planCode, nameAr:z.string(), nameEn:z.string()});
export const listingEntitlements=z.object({
  balances:z.record(z.string(),z.number().int()), freeListingSlots:z.number().int(), activeListings:z.number().int(),
  assignments:z.array(z.object({id,planSnapshot:plan,endsAt:z.iso.datetime()})),
});
export const planRequestPage=z.object({items:z.array(planRequest),next:id.nullable()});
export const adminPlanRequests=z.object({items:z.array(planRequest.extend({phone:phoneChallengeInput.shape.phone,
  agency:z.string().nullable(),note:z.string().nullable()})),next:id.nullable()});
export const assignmentInput=z.strictObject({requestId:id, externalRef:z.string().trim().max(120).optional(),recordedRevenueEgp:egpPrice.optional()});
export const assignmentResponse=z.object({id,status:z.enum(['ACTIVE','EXPIRED','REVOKED']),planSnapshot:plan,endsAt:z.iso.datetime()});
export const compoundSlug=referenceSlug;
export const compoundId=referenceId;
export const compoundDetail=z.object({id:z.number().int(),slug:referenceSlug,nameAr:z.string(),nameEn:z.string(),
  cityAr:z.string(),cityEn:z.string(),developer:z.string().nullable(),minPrice:egpPrice.nullable(),maxPrice:egpPrice.nullable(),
  units:z.array(z.object({ref:z.string(),title:z.string(),priceEgp:egpPrice}))});
export const compoundLeadInput=z.strictObject({fullName:z.string().trim().min(2).max(120),phone:phoneChallengeInput.shape.phone,
  budgetEgp:egpPrice.optional(),unitType:z.string().trim().min(1).max(80),purpose:z.enum(['SALE','RENT'])});
export const compoundLeadStatus=z.enum(['NEW','CONTACTED','QUALIFIED','ASSIGNED_TO_PARTNER','CLOSED_WON','CLOSED_LOST']);
export const compoundLeadReceipt=z.object({id,status:compoundLeadStatus});
export const compoundLeadChange=z.strictObject({status:compoundLeadStatus,assignee:z.string().trim().max(120).nullable(),
  note:z.string().trim().max(500).nullable()});
export const compoundLeadPage=z.object({items:z.array(compoundLeadReceipt.extend({
  compoundId:z.number().int(),fullName:z.string(),phone:phoneChallengeInput.shape.phone,budgetEgp:egpPrice.nullable(),
  unitType:z.string(), purpose:z.enum(['SALE','RENT']),assignee:z.string().nullable(), note:z.string().nullable(), createdAt:z.iso.datetime(),
})),next:id.nullable()});

export const planEditor=plan.pick({nameAr:true,nameEn:true,displayPriceEgp:true,includesVerifiedBadge:true}).extend({
  durationDays:z.number().int().min(1).max(365),listingSlots:z.number().int().min(0).max(10000),
  featureDays:z.number().int().min(0).max(10000),refreshCredits:z.number().int().min(0).max(10000),
  nameAr:z.string().trim().min(1).max(120),nameEn:z.string().trim().min(1).max(120),active:z.boolean(),
}).strict();
export const staffPlan=plan.extend({active:z.boolean()});
const decisionReason=z.string().trim().min(1).max(240);
export const assignmentChange=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('REVOKE'),reason:decisionReason}),
  z.strictObject({action:z.literal('EXTEND'),reason:decisionReason,days:z.number().int().min(1).max(365)}),
  z.strictObject({action:z.literal('ADJUST'),reason:decisionReason,
    credit:z.enum(['LISTING_SLOT','FEATURE_DAYS','REFRESH']),delta:z.number().int().min(-10000).max(10000).refine(delta=>delta!==0)}),
]);
export const assignmentHistory=z.object({items:z.array(assignmentResponse.extend({
  ledger:z.array(z.object({type:z.string(),entryType:z.string(),delta:z.number().int(),when:z.iso.datetime()})),
})),next:id.nullable()});
export const featureRequest=z.strictObject({days:z.number().int().min(1).max(30)});
export const featureReceipt=z.object({id});
