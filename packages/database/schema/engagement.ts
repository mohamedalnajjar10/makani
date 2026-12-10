import {sql} from 'drizzle-orm';
import {boolean, check, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid} from 'drizzle-orm/pg-core';
import {users} from './identity';
import {properties} from './properties';

export const favorites = pgTable('favorites', {
  userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  propertyId: uuid('property_id').notNull().references(() => properties.id, {onDelete: 'cascade'}),
  createdAt: timestamp('created_at', {withTimezone: true}).notNull().defaultNow(),
}, table => [
  primaryKey({columns: [table.userId, table.propertyId]}),
  index().on(table.propertyId),
]);

export const savedSearchFrequency = pgEnum('saved_search_frequency', ['INSTANT', 'DAILY']);

export const savedSearches = pgTable('saved_searches', {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  name: text().notNull(),
  filters: jsonb().notNull(),
  filtersHash: text('filters_hash').notNull(),
  locale: text().notNull(),
  frequency: savedSearchFrequency().notNull(),
  notifyPriceDrops: boolean('notify_price_drops').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', {withTimezone: true}).notNull().defaultNow(),
}, table => [
  index().on(table.userId, table.id),
  check('saved_searches_locale', sql`${table.locale} IN ('ar', 'en')`),
  check('saved_searches_name_length', sql`char_length(${table.name}) BETWEEN 1 AND 80`),
]);

export const contactReveals = pgTable('contact_reveals', {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  propertyId: uuid('property_id').notNull().references(() => properties.id, {onDelete: 'cascade'}),
  viewerId: uuid('viewer_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  ipHash: text('ip_hash').notNull(),
  keyHash: text('key_hash').notNull(),
  channel: text().notNull(),
  createdAt: timestamp('created_at', {withTimezone: true}).notNull().defaultNow(),
}, table => [
  index().on(table.viewerId, table.createdAt),
  unique().on(table.viewerId, table.keyHash),
  check('contact_reveals_channel', sql`${table.channel} IN ('PHONE', 'WHATSAPP')`),
]);
