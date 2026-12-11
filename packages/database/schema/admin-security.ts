import {bigint,index,pgTable,text,timestamp,uuid} from 'drizzle-orm/pg-core';
import {users} from './identity';

export const adminTotp = pgTable('admin_totp', {
  userId:uuid('user_id').primaryKey().references(()=>users.id,{onDelete:'cascade'}),
  encryptedSecret:text('encrypted_secret').notNull(),
  verifiedAt:timestamp('verified_at',{withTimezone:true}),
  lastCounter:bigint('last_counter',{mode:'bigint'}),
});

export const adminStepUp = pgTable('admin_step_up', {
  sessionId:uuid('session_id').primaryKey(),
  userId:uuid('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
  expiresAt:timestamp('expires_at',{withTimezone:true}).notNull(),
}, row=>[index().on(row.userId,row.expiresAt)]);
