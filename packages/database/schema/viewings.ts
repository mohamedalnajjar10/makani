import {sql} from 'drizzle-orm';
import {index, integer, pgEnum, pgTable, text, timestamp, unique, uuid, type AnyPgColumn} from 'drizzle-orm/pg-core';
import {users} from './identity';
import {properties, propertyRevisions} from './properties';

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const date = (name: string) => timestamp(name, {withTimezone: true});
export const viewingStatus = pgEnum('viewing_status', ['REQUESTED', 'ALTERNATIVE_PROPOSED', 'CONFIRMED', 'CANCELLED', 'DECLINED']);

export const viewingRequests = pgTable('viewing_requests', {
  id: id(),
  propertyId: uuid('property_id').notNull().references(() => properties.id),
  revisionId: uuid('revision_id').notNull().references(() => propertyRevisions.id),
  seekerId: uuid('seeker_id').notNull().references(() => users.id),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  contactPhone: text('contact_phone'),
  message: text(),
  keyHash: text('key_hash').notNull(),
  requestHash: text('request_hash').notNull(),
  status: viewingStatus().notNull().default('REQUESTED'),
  version: integer().notNull().default(1),
  round: integer().notNull().default(1),
  proposerId: uuid('proposer_id').notNull().references(() => users.id),
  confirmedSlotId: uuid('confirmed_slot_id').references((): AnyPgColumn => viewingSlots.id, {onDelete: 'set null'}),
  confirmedBy: uuid('confirmed_by').references(() => users.id),
  confirmedAt: date('confirmed_at'),
  cancelledBy: uuid('cancelled_by').references(() => users.id),
  cancelReason: text('cancel_reason'),
  createdAt: date('created_at').notNull().defaultNow(),
  updatedAt: date('updated_at').notNull().defaultNow(),
}, row => [unique().on(row.seekerId, row.keyHash), index().on(row.seekerId, row.id), index().on(row.ownerId, row.id)]);

export const viewingSlots = pgTable('viewing_slots', {
  id: id(),
  requestId: uuid('request_id').notNull().references(() => viewingRequests.id, {onDelete: 'cascade'}),
  startsAt: date('starts_at').notNull(),
  proposedBy: uuid('proposed_by').notNull().references(() => users.id),
  round: integer().notNull(),
}, row => [unique().on(row.requestId, row.round, row.startsAt)]);

export const viewingEvents = pgTable('viewing_events', {
  id: id(),
  requestId: uuid('request_id').notNull().references(() => viewingRequests.id, {onDelete: 'cascade'}),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  action: text().notNull(),
  version: integer().notNull(),
  slotId: uuid('slot_id').references(() => viewingSlots.id, {onDelete: 'set null'}),
  createdAt: date('created_at').notNull().defaultNow(),
}, row => [unique().on(row.requestId, row.version)]);
