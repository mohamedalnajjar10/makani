import {z} from 'zod';
import {phoneChallengeInput} from './identity.mjs';

const slotTime = z.iso.datetime({offset: true});
const slots = z.array(slotTime).min(1).max(3).refine(values => new Set(values.map(Date.parse)).size === values.length);
const version = z.number().int().positive();
export const viewingId = z.uuid();
export const viewingCreate = z.strictObject({
  slots, contactPhone: phoneChallengeInput.shape.phone, message: z.string().trim().max(500).optional(),
});
export const viewingPropose = z.strictObject({slots, version});
export const viewingConfirm = z.strictObject({slotId: viewingId, version});
export const viewingCancel = z.strictObject({reason: z.string().trim().min(1).max(240), version});
export const viewingDecline = z.strictObject({version});
export const viewingState = z.enum(['REQUESTED', 'ALTERNATIVE_PROPOSED', 'CONFIRMED', 'CANCELLED', 'DECLINED']);
export const viewingAction = z.enum(['REQUESTED', 'PROPOSED', 'CONFIRMED', 'RESCHEDULED', 'CANCELLED', 'DECLINED']);
export const viewingSummary = z.object({
  id: viewingId, ref: z.string(), status: viewingState, version, round: z.number().int(),
  displayTimezone: z.literal('Africa/Cairo'),
  participant: z.enum(['SEEKER','LISTER']),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  confirmedSlotId: viewingId.nullable(), confirmedAt: z.iso.datetime().nullable(), confirmedBy: viewingId.nullable(),
  cancelledBy: viewingId.nullable(), cancelReason: z.string().nullable(),
  confirmedStartsAt: z.iso.datetime().nullable(),
});
export const viewingDetail = viewingSummary.extend({
  contactPhone: phoneChallengeInput.shape.phone.nullable(),
  message: z.string().nullable(),
  proposerId: viewingId,
  canRespond: z.boolean(),
  slots: z.array(z.object({id: viewingId, startsAt: z.iso.datetime(), round: z.number().int(), proposedBy: viewingId})),
  events: z.array(z.object({id: viewingId, actorId: viewingId, actor: z.enum(['SEEKER','LISTER']),
    action: viewingAction, createdAt: z.iso.datetime(), slotId: viewingId.nullable()})),
});
export const viewingPage = z.object({items:z.array(viewingSummary), next:viewingId.nullable()});
