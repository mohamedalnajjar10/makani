import {sql} from 'drizzle-orm';
import {boolean,check,date,index,integer,pgTable,primaryKey,text,timestamp,uuid} from 'drizzle-orm/pg-core';
import {users} from './identity';

export const sponsoredSlots=pgTable('sponsored_slots',{
  id:uuid().primaryKey(), type:text().notNull(), gov:integer(), city:integer(), district:integer(), category:integer(),
  nameAr:text('name_ar').notNull(),nameEn:text('name_en').notNull(),imageUrl:text('image_url').notNull(),targetUrl:text('target_url').notNull(),
  startsAt:timestamp('starts_at',{withTimezone:true}).notNull(),endsAt:timestamp('ends_at',{withTimezone:true}).notNull(),
  priority:integer().notNull().default(0),active:boolean().notNull().default(true),
  createdBy:uuid('created_by').notNull().references(()=>users.id),
},row=>[index().on(row.active,row.startsAt,row.endsAt),check('sponsored_slots_dates',sql`${row.endsAt}>${row.startsAt}`)]);
export const sponsoredDaily=pgTable('sponsored_daily',{
  slotId:uuid('slot_id').notNull().references(()=>sponsoredSlots.id,{onDelete:'cascade'}),day:date().notNull(),
  impressions:integer().notNull().default(0),clicks:integer().notNull().default(0),
},row=>[primaryKey({columns:[row.slotId,row.day]}),
  check('sponsored_daily_nonnegative',sql`${row.impressions}>=0 AND ${row.clicks}>=0`)]);
export const sponsoredBatches=pgTable('sponsored_batches',{
  id:uuid().primaryKey(),appliedAt:timestamp('applied_at',{withTimezone:true}).notNull().defaultNow(),
});
