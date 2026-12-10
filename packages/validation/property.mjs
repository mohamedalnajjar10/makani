import {z} from 'zod';
import {egpPrice} from './property-public.mjs';

export const propertyStatus = z.enum(['DRAFT','PENDING_REVIEW','CHANGES_REQUESTED','REJECTED','PUBLISHED','SOLD','RENTED','EXPIRED','ARCHIVED','SUSPENDED']);
export const revisionStatus = z.enum(['EDITING','SUBMITTED','CHANGES_REQUESTED','REJECTED','APPROVED','SUPERSEDED','WITHDRAWN']);
export const propertyVersion = z.object({version: z.number().int().min(1)});
export const listingStart = z.strictObject({purpose: z.enum(['SALE','RENT']), categoryId: z.number().int().min(1).max(32767)});
export const rentPeriod = z.enum(['DAILY','WEEKLY','MONTHLY','YEARLY']);
const referenceId = z.number().int().min(1).max(2147483647);
export const listingLocation = z.strictObject({
  governorateId: referenceId.max(32767), cityId: referenceId,
  districtId: referenceId.optional(), compoundId: referenceId.optional(),
  precision: z.enum(['AREA_ONLY','APPROXIMATE','EXACT']),
  pin: z.strictObject({lat: z.number().min(21).max(32), lng: z.number().min(24).max(37)}).optional(),
}).refine(value => (value.precision === 'AREA_ONLY') === (value.pin === undefined), 'LOCATION_PIN');
export const listingContent = z.strictObject({
  title: z.string().trim().min(5).max(120),
  titleEn: z.string().trim().min(5).max(120).optional(),
  description: z.string().trim().min(15).max(5000),
  location: listingLocation,
  areaSqm: z.number().positive().max(1e7),
  attributes: z.record(z.string().max(64), z.union([z.string().max(120), z.number(), z.boolean()])),
  amenities: z.array(referenceId).max(9),
  priceEgp: egpPrice,
  rentPeriod: rentPeriod.nullable(),
  payment: z.enum(['CASH','INSTALLMENTS']),
});
export const draftContent = listingContent.partial().extend({
  title: z.string().trim().max(120).optional(),
  titleEn: z.string().trim().max(120).optional(),
  description: z.string().trim().max(5000).optional(),
});
export const editListing = z.strictObject({
  ...propertyVersion.shape, revisionId: z.uuid(), content: draftContent, photos: z.array(z.uuid()).max(20),
}).refine(value => new Set(value.photos).size === value.photos.length);
export const ownerTransition = z.strictObject({
  ...propertyVersion.shape, action: z.enum(['EDIT','SUBMIT','WITHDRAW','SOLD','RENTED','RENEW','RELIST','CANCEL_EDIT']),
});
export const reviewDecision = z.strictObject({
  ...propertyVersion.shape, revisionId: z.uuid(), decision: z.enum(['APPROVE','REJECT','REQUEST_CHANGES']),
  reason: z.string().trim().min(1).max(500).optional(),
}).refine(value => value.decision === 'APPROVE' || Boolean(value.reason));
export const reviewVisibility = z.strictObject({
  ...propertyVersion.shape, action: z.enum(['SUSPEND','UNSUSPEND']), reason: z.string().trim().min(1).max(500),
});
export const photoRevocation = z.strictObject({
  ...propertyVersion.shape, mediaId: z.uuid(), reason: z.string().trim().min(1).max(500),
});
export const photoIntent = z.strictObject({
  revisionId: z.uuid(), mime: z.enum(['image/jpeg','image/png','image/webp','image/heic']),
  bytes: z.number().int().min(1).max(15 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export const listingCursor = z.uuid();
export const listingRef = z.string().regex(/^EG-\d{1,18}$/);
export const listingMediaSize = z.enum(['thumb','md','lg']);
export const photoState = z.enum(['INTENT','UPLOADED','READY','FAILED','ABANDONED']);
export const listingEditor = z.object({
  id: z.uuid(), state: revisionStatus, content: draftContent, photos: z.array(z.uuid()), reason: z.string().nullable(),
});
export const listingSummary = listingStart.extend({
  id: z.uuid(), ref: listingRef, version: propertyVersion.shape.version, status: propertyStatus,
  liveRevisionId: z.uuid().nullable(), expiresAt: z.iso.datetime().nullable(), editor: listingEditor.nullable(),
});
export const listingDetail = listingSummary.extend({
  media: z.array(z.object({id: z.uuid(), status: photoState, duplicate: z.boolean()})),
  history: z.array(z.object({
    version: propertyVersion.shape.version, fromStatus: propertyStatus.nullable(), toStatus: propertyStatus,
    action: z.string(), reason: z.string().nullable(), occurredAt: z.iso.datetime(),
  })),
});
export const propertyReviewDetail=listingDetail.extend({publisherHistory:z.array(z.object({
  ref:listingRef,decision:z.enum(['APPROVE','REQUEST_CHANGES','REJECT']),occurredAt:z.iso.datetime(),
}))});
export const listingPage = z.object({
  items: z.array(listingSummary), next: z.uuid().nullable(), stats: z.record(z.string(), z.number().int()),
});
export const photoUpload = z.object({
  mediaId: z.uuid(), presignedPutUrl: z.url(), requiredHeaders: z.record(z.string(), z.string()), expiresIn: z.literal(300),
});
export const reviewLock = z.object({expiresAt: z.iso.datetime()});
export const mediaPreview = z.object({url: z.url()});
