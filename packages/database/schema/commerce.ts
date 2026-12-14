import {sql} from 'drizzle-orm';
import {bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uuid} from 'drizzle-orm/pg-core';
import {users} from './identity';
import {properties} from './properties';
import {compounds} from './locations';

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const date = (name: string) => timestamp(name, {withTimezone: true});

export const plans = pgTable('plans', {
  id: id(), code: text().notNull().unique(), nameAr: text('name_ar').notNull(), nameEn: text('name_en').notNull(),
  displayPriceEgp: bigint('display_price_egp',{mode:'bigint'}), durationDays: smallint('duration_days').notNull(),
  listingSlots: integer('listing_slots').notNull(), featureDays: integer('feature_days').notNull(),
  refreshCredits: integer('refresh_credits').notNull(),
  includesVerifiedBadge: boolean('includes_verified_badge').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
}, row=>[
  check('plans_nonnegative_credits',sql`${row.listingSlots}>=0 AND ${row.featureDays}>=0 AND ${row.refreshCredits}>=0`),
  check('plans_positive_duration_price',sql`${row.durationDays}>0 AND (${row.displayPriceEgp} IS NULL OR ${row.displayPriceEgp}>=0)`),
]);

export const planRequests = pgTable('plan_requests', {
  id:id(), userId:uuid('user_id').notNull().references(()=>users.id), planId:uuid('plan_id').notNull().references(()=>plans.id),
  propertyId:uuid('property_id').references(()=>properties.id), phone:text().notNull(), agency:text(), note:text(),
  status:text().notNull().default('NEW'), createdAt:date('created_at').notNull().defaultNow(),
  handledBy:uuid('handled_by').references(()=>users.id), handledAt:date('handled_at'),
  keyHash:text('key_hash').notNull(), requestHash:text('request_hash').notNull(),
}, row=>[index().on(row.userId,row.id),index().on(row.status,row.id),unique().on(row.userId,row.keyHash),
  check('plan_requests_status',sql`${row.status} IN ('NEW','ACTIVATED','DECLINED')`)]);

export const userPlanAssignments = pgTable('user_plan_assignments', {
  id:id(), userId:uuid('user_id').notNull().references(()=>users.id), planId:uuid('plan_id').notNull().references(()=>plans.id),
  requestId:uuid('request_id').notNull().unique().references(()=>planRequests.id), planSnapshot:jsonb('plan_snapshot').notNull(),
  startsAt:date('starts_at').notNull().defaultNow(), endsAt:date('ends_at').notNull(),
  status:text().notNull().default('ACTIVE'), createdBy:uuid('created_by').notNull().references(()=>users.id),
  externalRef:text('external_ref'), recordedRevenueEgp:bigint('recorded_revenue_egp',{mode:'bigint'}), activationKey:text('activation_key').notNull(),
}, row=>[index().on(row.userId,row.id),index().on(row.status,row.endsAt),
  check('assignments_status',sql`${row.status} IN ('ACTIVE','EXPIRED','REVOKED')`),
  check('assignments_valid_window_revenue',sql`${row.endsAt}>${row.startsAt} AND (${row.recordedRevenueEgp} IS NULL OR ${row.recordedRevenueEgp}>=0)`),
]);

export const userEntitlements = pgTable('user_entitlements', {
  userId:uuid('user_id').notNull().references(()=>users.id), creditType:text('credit_type').notNull(),
  balance:integer().notNull(), updatedAt:date('updated_at').notNull().defaultNow(),
}, row=>[primaryKey({columns:[row.userId,row.creditType]}),check('entitlement_nonnegative',sql`${row.balance}>=0`),
  check('user_entitlements_credit_type',sql`${row.creditType} IN ('LISTING_SLOT','FEATURE_DAYS','REFRESH')`)]);

export const entitlementLedger = pgTable('entitlement_ledger', {
  id:id(), userId:uuid('user_id').notNull().references(()=>users.id), creditType:text('credit_type').notNull(),
  entryType:text('entry_type').notNull(), delta:integer().notNull(), assignmentId:uuid('assignment_id').notNull().references(()=>userPlanAssignments.id),
  activityKey:text('activity_key').notNull().unique(), createdAt:date('created_at').notNull().defaultNow(),
  actorId:uuid('actor_id').references(()=>users.id),
}, row=>[index().on(row.userId,row.id),index().on(row.assignmentId,row.creditType),
  check('entitlement_ledger_valid_entry',sql`${row.delta}<>0 AND ${row.creditType} IN ('LISTING_SLOT','FEATURE_DAYS','REFRESH') AND ${row.entryType} IN ('GRANT','CONSUME','EXPIRE','REVOKE','ADJUST')`)]);

export const featurePlacements = pgTable('feature_placements', {
  id:id(), propertyId:uuid('property_id').notNull().references(()=>properties.id),
  assignmentId:uuid('assignment_id').notNull().references(()=>userPlanAssignments.id),
  grantEntryId:uuid('grant_entry_id').notNull().references(()=>entitlementLedger.id), startsAt:date('starts_at').notNull().defaultNow(),
  endsAt:date('ends_at').notNull(), status:text().notNull().default('ACTIVE'),
}, row=>[index().on(row.propertyId,row.status,row.endsAt),index().on(row.assignmentId),
  check('feature_placements_valid_window_status',sql`${row.endsAt}>${row.startsAt} AND ${row.status} IN ('ACTIVE','ENDED','REVOKED')`)]);

export const compoundLeads = pgTable('compound_leads', {
  id:id(), compoundId:integer('compound_id').notNull().references(()=>compounds.id),
  fullName:text('full_name').notNull(), phone:text().notNull(), budgetEgp:bigint('budget_egp',{mode:'bigint'}),
  unitType:text('unit_type').notNull(), purpose:text().notNull(),
  status:text().notNull().default('NEW'), assignee:text(), note:text(), createdAt:date('created_at').defaultNow().notNull(),
  keyHash:text('key_hash').notNull().unique(), requestHash:text('request_hash').notNull(),
}, row=>[index().on(row.compoundId,row.id),index().on(row.status,row.id),
  check('compound_leads_valid_fields',sql`(${row.budgetEgp} IS NULL OR ${row.budgetEgp}>0) AND ${row.purpose} IN ('SALE','RENT') AND ${row.status} IN ('NEW','CONTACTED','QUALIFIED','ASSIGNED_TO_PARTNER','CLOSED_WON','CLOSED_LOST')`)]);
