import {sql} from 'drizzle-orm';
import {boolean, check, customType, foreignKey, index, integer, pgEnum, pgTable,
  smallint, text, unique} from 'drizzle-orm/pg-core';

const point = customType<{data: string}>({dataType: () => 'geography(Point,4326)'});
const boundary = customType<{data: string}>({dataType: () => 'geography(MultiPolygon,4326)'});

function names() {
  return {slug: text().notNull(), nameAr: text('name_ar').notNull(), nameEn: text('name_en').notNull(),
    center: point(), isActive: boolean('is_active').notNull().default(true)};
}

export const governorates = pgTable('governorates', {
  id: smallint().primaryKey(), ...names(), sortOrder: integer('sort_order').notNull(),
}, table => [unique().on(table.slug), index().using('gist', table.center),
  check('governorates_egypt_bounds', sql`${table.center} IS NULL OR (ST_Y(${table.center}::geometry) BETWEEN 22 AND 31.7 AND ST_X(${table.center}::geometry) BETWEEN 24.7 AND 37)`)]);

export const cities = pgTable('cities', {
  id: integer().primaryKey(), governorateId: smallint('governorate_id').notNull().references(() => governorates.id),
  ...names(),
}, table => [
  unique().on(table.governorateId, table.slug), unique().on(table.id, table.governorateId),
  index().using('gist', table.center),
  check('cities_egypt_bounds', sql`${table.center} IS NULL OR (ST_Y(${table.center}::geometry) BETWEEN 22 AND 31.7 AND ST_X(${table.center}::geometry) BETWEEN 24.7 AND 37)`),
]);

export const districts = pgTable('districts', {
  id: integer().primaryKey(), cityId: integer('city_id').notNull().references(() => cities.id),
  ...names(), boundary: boundary(),
}, table => [
  unique().on(table.cityId, table.slug), unique().on(table.id, table.cityId),
  index().using('gist', table.center),
  check('districts_egypt_bounds', sql`${table.center} IS NULL OR (ST_Y(${table.center}::geometry) BETWEEN 22 AND 31.7 AND ST_X(${table.center}::geometry) BETWEEN 24.7 AND 37)`),
]);

export const compounds = pgTable('compounds', {
  id: integer().primaryKey(), cityId: integer('city_id').notNull().references(() => cities.id),
  districtId: integer('district_id'), ...names(), boundary: boundary(), developerName: text('developer_name'),
}, table => [
  foreignKey({columns: [table.districtId, table.cityId], foreignColumns: [districts.id, districts.cityId]}),
  unique().on(table.cityId, table.slug), unique().on(table.id, table.cityId),
  index().using('gist', table.center),
  check('compounds_egypt_bounds', sql`${table.center} IS NULL OR (ST_Y(${table.center}::geometry) BETWEEN 22 AND 31.7 AND ST_X(${table.center}::geometry) BETWEEN 24.7 AND 37)`),
]);

export const aliasKind = pgEnum('location_alias_kind', ['SPELLING', 'TRANSLATION', 'ABBREVIATION', 'COLLOQUIAL']);

export const locationAliases = pgTable('location_aliases', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  governorateId: smallint('governorate_id').references(() => governorates.id, {onDelete: 'cascade'}),
  cityId: integer('city_id').references(() => cities.id, {onDelete: 'cascade'}),
  districtId: integer('district_id').references(() => districts.id, {onDelete: 'cascade'}),
  compoundId: integer('compound_id').references(() => compounds.id, {onDelete: 'cascade'}),
  alias: text().notNull(), aliasNormalized: text('alias_normalized').notNull(),
  locale: text().notNull(), kind: aliasKind().notNull(),
}, table => [
  check('location_alias_exactly_one_parent', sql`num_nonnulls(${table.governorateId}, ${table.cityId}, ${table.districtId}, ${table.compoundId}) = 1`),
  check('location_alias_supported_locale', sql`${table.locale} IN ('ar', 'en')`),
  unique('location_alias_entity_normalized_locale_unique').on(
    table.governorateId, table.cityId, table.districtId, table.compoundId, table.aliasNormalized, table.locale,
  ).nullsNotDistinct(),
  index().using('gin', table.aliasNormalized.op('gin_trgm_ops')),
]);
