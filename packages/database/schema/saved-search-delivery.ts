import {sql} from 'drizzle-orm';
import {bigint, check, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid} from 'drizzle-orm/pg-core';
import {savedSearches} from './engagement';
import {outboxEvents, users} from './identity';
import {properties, propertyRevisions} from './properties';

const date = (name: string) => timestamp(name, {withTimezone: true});
const id = () => uuid().primaryKey().default(sql`uuidv7()`);
export const state = pgEnum('saved_search_delivery_state', ['QUEUED', 'SENDING', 'SENT', 'SKIPPED']);
export const trigger = pgEnum('saved_search_trigger', ['NEW_MATCH', 'PRICE_DROP']);

export const savedSearchPublicationReceipts = pgTable('saved_search_publication_receipts', {
  eventId: uuid('event_id').primaryKey().references(() => outboxEvents.id, {onDelete: 'cascade'}),
  processedAt: date('processed_at').notNull().defaultNow(),
});

export const searchIndexReceipts = pgTable('search_index_receipts', {
  eventId: uuid('event_id').primaryKey().references(() => outboxEvents.id, {onDelete: 'cascade'}),
  processedAt: date('processed_at').notNull().defaultNow(),
});

export const savedSearchMail = pgTable('saved_search_mail', {
  id: id(),
  savedSearchId: uuid('saved_search_id').notNull().references(() => savedSearches.id, {onDelete: 'cascade'}),
  groupKey: text('group_key').notNull(),
  availableAt: date('available_at').notNull(),
  status: state().notNull().default('QUEUED'),
  attempts: integer().notNull().default(0),
  claimedAt: date('claimed_at'),
  sentAt: date('sent_at'),
  providerMessageId: text('provider_message_id'),
  lastError: text('last_error'),
}, table => [
  unique().on(table.savedSearchId, table.groupKey),
  index().on(table.availableAt, table.id).where(sql`${table.status} IN ('QUEUED', 'SENDING')`),
]);

export const savedSearchDeliveries = pgTable('saved_search_deliveries', {
  id: id(),
  savedSearchId: uuid('saved_search_id').notNull().references(() => savedSearches.id, {onDelete: 'cascade'}),
  userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  propertyId: uuid('property_id').notNull().references(() => properties.id, {onDelete: 'cascade'}),
  revisionId: uuid('revision_id').notNull().references(() => propertyRevisions.id, {onDelete: 'cascade'}),
  mailId: uuid('mail_id').notNull().references(() => savedSearchMail.id, {onDelete: 'cascade'}),
  trigger: trigger().notNull(),
  dedupeKey: text('dedupe_key').notNull(),
  channel: text().notNull().default('EMAIL'),
  priceAtSend: bigint('price_at_send', {mode: 'bigint'}).notNull(),
  rentPeriod: text('rent_period'),
  filtersHash: text('filters_hash').notNull(),
  status: state().notNull().default('QUEUED'),
  claimedAt: date('claimed_at'),
  sentAt: date('sent_at'),
}, table => [
  unique().on(table.savedSearchId, table.trigger, table.dedupeKey, table.channel),
  index().on(table.mailId),
  index().on(table.savedSearchId, table.propertyId, table.sentAt).where(sql`${table.status} = 'SENT'`),
  check('saved_search_deliveries_channel', sql`${table.channel} = 'EMAIL'`),
  check('saved_search_deliveries_positive_price', sql`${table.priceAtSend} > 0`),
]);
