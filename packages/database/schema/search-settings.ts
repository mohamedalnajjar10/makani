import {boolean,pgTable,text} from 'drizzle-orm/pg-core';

export const searchSynonyms=pgTable('search_synonyms',{
  term:text().primaryKey(),
  values:text().array().notNull(),
  active:boolean().notNull().default(true),
});