import {sql} from 'drizzle-orm';
import {bigint, boolean, check, foreignKey, index, integer, jsonb, pgEnum, pgSequence, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn} from 'drizzle-orm/pg-core';
import {users} from './identity';
import {categories, listingPurpose, rentPeriod} from './index';

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const date = (name: string) => timestamp(name, {withTimezone: true});
export const propertyRef = pgSequence('property_ref', {startWith: 10000, increment: 7});
export const listingState = pgEnum('property_state', ['DRAFT','PENDING_REVIEW','CHANGES_REQUESTED','REJECTED','PUBLISHED','SOLD','RENTED','EXPIRED','ARCHIVED','SUSPENDED']);
export const revisionState = pgEnum('revision_state', ['EDITING','SUBMITTED','CHANGES_REQUESTED','REJECTED','APPROVED','SUPERSEDED','WITHDRAWN']);
export const mediaState = pgEnum('property_media_state', ['INTENT','UPLOADED','READY','FAILED','ABANDONED']);

export const properties = pgTable('properties', {
  id: id(), ownerId: uuid('owner_id').notNull().references(() => users.id),
  ref: text().notNull().default(sql`'EG-' || nextval('property_ref')::text`).unique(),
  categoryId: smallint('category_id').notNull().references(() => categories.id),
  purpose: listingPurpose().notNull(), status: listingState().notNull().default('DRAFT'),
  version: integer().notNull().default(1),
  liveRevisionId: uuid('live_revision_id').references((): AnyPgColumn => propertyRevisions.id),
  editorId: uuid('editor_id').references((): AnyPgColumn => propertyRevisions.id),
  expiresAt: date('expires_at'), createdAt: date('created_at').notNull().defaultNow(),
}, t => [
  index().on(t.ownerId, t.id),
  index().on(t.expiresAt, t.id).where(sql`${t.status} = 'PUBLISHED'`),
  check('properties_published_reference', sql`${t.status} <> 'PUBLISHED' OR (${t.liveRevisionId} IS NOT NULL AND ${t.expiresAt} IS NOT NULL)`),
]);

export const propertyRevisions = pgTable('property_revisions', {
  id: id(), propertyId: uuid('property_id').notNull().references(() => properties.id),
  state: revisionState().notNull().default('EDITING'),
  content: jsonb().notNull().default({}),
  publicLocation: jsonb('public_location'),
  priceEgp: bigint('price_egp', {mode: 'bigint'}),
  rentPeriod: rentPeriod('rent_period'),
  contentHash: text('content_hash'),
  reason: text(), createdAt: date('created_at').notNull().defaultNow(),
}, t => [
  unique().on(t.id, t.propertyId),
  uniqueIndex('property_active_edit').on(t.propertyId).where(sql`${t.state} IN ('EDITING','SUBMITTED','CHANGES_REQUESTED')`),
  check('property_revisions_positive_price', sql`${t.priceEgp} IS NULL OR ${t.priceEgp} > 0`),
]);

export const mediaAssets = pgTable('media_assets', {
  id: id(), propertyId: uuid('property_id').notNull().references(() => properties.id),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  uploadedFor: uuid('uploaded_for').notNull().references(() => propertyRevisions.id),
  status: mediaState().notNull().default('INTENT'), mime: text().notNull(),
  bytes: integer().notNull(), sha256: text().notNull(),
  blurhash: text(), phash: text(), duplicate: boolean().notNull().default(false),
  revokedAt: date('revoked_at'), revokedReason: text('revoked_reason'), variantsDeletedAt: date('variants_deleted_at'),
  originalsDeletedAt: date('originals_deleted_at'), createdAt: date('created_at').notNull().defaultNow(),
}, t => [index().on(t.propertyId), index().on(t.uploadedFor), index().on(t.status,t.createdAt),
  check('media_assets_positive_bytes', sql`${t.bytes} > 0`)]);

export const revisionMedia = pgTable('revision_media', {
  revisionId: uuid('revision_id').notNull().references(() => propertyRevisions.id),
  mediaId: uuid('media_id').notNull().references(() => mediaAssets.id), sortOrder: smallint('sort_order').notNull(),
}, t => [primaryKey({columns: [t.revisionId,t.mediaId]}), unique().on(t.revisionId,t.sortOrder), index().on(t.mediaId),
  check('revision_media_nonnegative_order', sql`${t.sortOrder} >= 0`)]);

export const propertyStatusHistory = pgTable('property_status_history', {
  id: id(), propertyId: uuid('property_id').notNull().references(() => properties.id),
  revisionId: uuid('revision_id').references(() => propertyRevisions.id), version: integer().notNull(),
  fromStatus: listingState('from_status'), toStatus: listingState('to_status').notNull(),
  action: text().notNull(), actorId: uuid('actor_id').references(() => users.id),
  reason: text(), createdAt: date('created_at').notNull().defaultNow(),
}, t => [unique().on(t.propertyId,t.version)]);

export const moderationLocks = pgTable('moderation_locks', {
  revisionId: uuid('revision_id').primaryKey().references(() => propertyRevisions.id),
  moderatorId: uuid('moderator_id').notNull().references(() => users.id), expiresAt: date('expires_at').notNull(),
});
export const moderationDecisions = pgTable('moderation_decisions', {
  id: id(), propertyId: uuid('property_id').notNull().references(() => properties.id),
  revisionId: uuid('revision_id').notNull().references(() => propertyRevisions.id).unique(),
  moderatorId: uuid('moderator_id').notNull().references(() => users.id),
  decision: text().notNull(), reason: text(), contentHash: text('content_hash').notNull(),
  createdAt: date('created_at').notNull().defaultNow(),
}, t => [
  foreignKey({columns:[t.revisionId,t.propertyId],foreignColumns:[propertyRevisions.id,propertyRevisions.propertyId]}),
  check('moderation_decisions_valid_decision', sql`${t.decision} IN ('APPROVE','REJECT','REQUEST_CHANGES')`),
]);

export const propertyPublication = pgTable('property_publication', {
  propertyId: uuid('property_id').primaryKey().references(() => properties.id),
  version: integer().notNull(), projection: jsonb(), expiresAt: date('expires_at'),
});
