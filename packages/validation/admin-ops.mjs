import {z} from 'zod';
export const moderationQueueItem=z.object({id:z.uuid(),ref:z.string(),revisionId:z.uuid(),version:z.number().int(),
  title:z.string(),publisher:z.string(),isNew:z.boolean(),duplicate:z.boolean(),reports:z.number().int(),
  priority:z.number().int(),submittedAt:z.iso.datetime(),
});
export const moderationQueue=z.object({items:z.array(moderationQueueItem),next:z.string().nullable()});
export const moderationCursor=z.object({priority:z.number().int().min(0).max(7),submittedAt:z.iso.datetime(),id:z.uuid()});
export const adminMetrics=z.object({newListings:z.number().int(),approved:z.number().int(),rejected:z.number().int(),
  newUsers:z.number().int(),medianReviewSeconds:z.number().nullable(),leads:z.number().int(),recordedRevenueEgp:z.string().nullable(),
  distributions:z.array(z.object({governorate:z.number().int(),category:z.number().int(),count:z.number().int()})),
});
export const auditEntry=z.object({id:z.uuid(),actorId:z.uuid().nullable(),event:z.string(),resourceId:z.guid().nullable(),createdAt:z.iso.datetime(),changes:z.record(z.string(),z.unknown()).nullable()});
export const auditPage=z.object({items:z.array(auditEntry),next:z.uuid().nullable()});
export const auditFilters=z.object({cursor:z.uuid().optional(),actorId:z.uuid().optional(),resourceId:z.guid().optional(),
  from:z.iso.date().optional(),to:z.iso.date().optional()});

export const staffUserQuery=z.object({q:z.string().trim().max(254).optional(),cursor:z.uuid().optional()});
export const staffUser=z.object({id:z.uuid(),name:z.string(),email:z.email().nullable(),phoneSuffix:z.string().nullable(),
  role:z.enum(['SEEKER','LISTER','MODERATOR','ADMIN']),status:z.enum(['ACTIVE','SUSPENDED','BANNED','PENDING_DELETION','DELETED']),
  verified:z.boolean(),trusted:z.boolean()});
export const staffUserPage=z.object({items:z.array(staffUser), next:z.uuid().nullable()});
export const staffUserUpdate=z.strictObject({role:staffUser.shape.role,status:z.enum(['ACTIVE','SUSPENDED','BANNED']),
  verified:z.boolean(),trusted:z.boolean()});
export const staffSessions=z.object({items:z.array(z.object({id:z.uuid(),platform:z.string(),lastSeen:z.iso.datetime()})),
  next:z.uuid().nullable()});
export const staffSessionRevoked=z.object({revoked:z.literal(true)});