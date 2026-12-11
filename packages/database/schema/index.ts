import {boolean, integer, pgEnum, pgTable, smallint, text} from 'drizzle-orm/pg-core';

export const listingPurpose = pgEnum('listing_purpose', ['SALE', 'RENT']);
export const rentPeriod = pgEnum('rent_period', ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);

export const categoryGroups = pgTable('category_groups', {
  id: smallint().primaryKey(),
  slug: text().notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const categories = pgTable('categories', {
  id: smallint().primaryKey(),
  groupId: smallint('group_id').notNull().references(() => categoryGroups.id),
  slug: text().notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  allowedPurposes: listingPurpose('allowed_purposes').array().notNull(),
  allowedRentPeriods: rentPeriod('allowed_rent_periods').array().notNull(),
  version: integer('attributes_schema_version').notNull(),
  icon: text().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const amenities = pgTable('amenities', {
  id: smallint().primaryKey(),
  slug: text().notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  categoryIds: smallint('applicable_category_ids').array().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});
