import {sql} from 'drizzle-orm';
import {check,index,pgTable,text,timestamp,unique,uuid} from 'drizzle-orm/pg-core';
import {users} from './identity';
import {mediaAssets,properties} from './properties';

const id=()=>uuid().primaryKey().default(sql`uuidv7()`);
const time=(name:string)=>timestamp(name,{withTimezone:true});

export const reports=pgTable('reports',{
  id:id(),propertyId:uuid('property_id').notNull().references(()=>properties.id,{onDelete:'cascade'}),
  mediaId:uuid('media_id').references(()=>mediaAssets.id,{onDelete:'cascade'}),
  reporterId:uuid('reporter_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
  reason:text().notNull(),details:text(),createdAt:time('created_at').notNull().defaultNow(),
  status:text().notNull().default('OPEN'),handledBy:uuid('handled_by').references(()=>users.id),resolution:text(),
},row=>[unique().on(row.propertyId,row.reporterId,row.mediaId).nullsNotDistinct(),index().on(row.status,row.propertyId),
  check('reports_valid_status',sql`${row.status} IN ('OPEN','RESOLVED')`)]);

export const leadEvents=pgTable('lead_events',{
  id:id(),actionId:uuid('action_id').notNull().unique(),type:text().notNull(),actorId:uuid('actor_id').references(()=>users.id,{onDelete:'set null'}),
  ownerId:uuid('owner_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
  propertyId:uuid('property_id').notNull().references(()=>properties.id,{onDelete:'cascade'}),
  createdAt:time('created_at').notNull().defaultNow(),
},row=>[index().on(row.ownerId,row.propertyId,row.createdAt),
  check('lead_events_valid_type',sql`${row.type} IN ('VIEW_PHONE','CALL_CLICK','WHATSAPP_CLICK','SHARE','VIEWING_REQUEST')`)]);
