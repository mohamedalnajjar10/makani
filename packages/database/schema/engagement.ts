import {index, pgTable, primaryKey, timestamp, uuid} from 'drizzle-orm/pg-core';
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
