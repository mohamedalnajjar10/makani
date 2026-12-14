import {sql} from 'drizzle-orm';
import {
  boolean, check, customType, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp,
  unique, uniqueIndex, uuid, type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const citext = customType<{data: string}>({dataType: () => 'citext'});
const timestamptz = (/** @type {string} */ name: string) => timestamp(name, {withTimezone: true});
const id = () => uuid().primaryKey().default(sql`uuidv7()`);

export const userRole = pgEnum('user_role', ['SEEKER', 'LISTER', 'MODERATOR', 'ADMIN']);
export const listerType = pgEnum('lister_type', ['OWNER', 'BROKER', 'DEVELOPER']);
export const userStatus = pgEnum('user_status', ['ACTIVE', 'SUSPENDED', 'BANNED', 'PENDING_DELETION', 'DELETED']);
export const oauthProvider = pgEnum('oauth_provider', ['GOOGLE', 'APPLE']);
export const sessionPlatform = pgEnum('session_platform', ['WEB', 'IOS', 'ANDROID']);
export const otpPurpose = pgEnum('otp_purpose', ['VERIFY_PHONE', 'LOGIN']);
export const otpChannel = pgEnum('otp_channel', ['WHATSAPP', 'SMS']);

export const users = pgTable('users', {
  id: id(), email: citext(), phoneE164: text('phone_e164'),
  phoneVerifiedAt: timestamptz('phone_verified_at'), emailVerifiedAt: timestamptz('email_verified_at'),
  passwordHash: text('password_hash'), fullName: text('full_name').notNull(),
  role: userRole().notNull().default('SEEKER'), status: userStatus().notNull().default('ACTIVE'),
  listerType: listerType('lister_type'), isVerifiedBadge: boolean('is_verified_badge').notNull().default(false),
  trustedPublisher: boolean('trusted_publisher').notNull().default(false),
  preferredLocale: text('preferred_locale').notNull().default('ar'),
  tokenVersion: integer('token_version').notNull().default(0),
  deletionRequestedAt: timestamptz('deletion_requested_at'), deletedAt: timestamptz('deleted_at'),
  createdAt: timestamptz('created_at').notNull().defaultNow(), updatedAt: timestamptz('updated_at').notNull().defaultNow(),
}, table => [
  uniqueIndex('users_active_email_unique').on(table.email).where(sql`${table.deletedAt} IS NULL`),
  uniqueIndex('users_active_phone_unique').on(table.phoneE164).where(sql`${table.deletedAt} IS NULL`),
  check('users_egyptian_phone', sql`${table.phoneE164} ~ '^[+]20(10|11|12|15)[0-9]{8}$'`),
  check('users_supported_locale', sql`${table.preferredLocale} IN ('ar', 'en')`),
]);

export const oauthAccounts = pgTable('oauth_accounts', {
  id: id(), userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  provider: oauthProvider().notNull(), providerUserId: text('provider_user_id').notNull(),
  email: citext(),
}, table => [unique().on(table.provider, table.providerUserId), index().on(table.userId)]);

export const refreshTokens = pgTable('refresh_tokens', {
  id: id(), userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  familyId: uuid('family_id').notNull(), tokenHash: text('token_hash').notNull().unique(),
  platform: sessionPlatform().notNull(), deviceName: text('device_name'),
  expiresAt: timestamptz('expires_at').notNull(), revokedAt: timestamptz('revoked_at'),
  createdAt: timestamptz('created_at').notNull().defaultNow(), replacedBy: uuid('replaced_by').references((): AnyPgColumn => refreshTokens.id, {onDelete: 'set null'}),
}, table => [
  index().on(table.userId, table.createdAt, table.id),
  index().on(table.familyId),
  uniqueIndex('refresh_family_single_current').on(table.familyId).where(sql`${table.revokedAt} IS NULL`),
]);

export const otpChallenges = pgTable('otp_challenges', {
  id: id(), userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  phoneE164: text('phone_e164').notNull(), purpose: otpPurpose().notNull(),
  channel: otpChannel().notNull(), codeHash: text('code_hash').notNull(),
  attempts: smallint().notNull().default(0), expiresAt: timestamptz('expires_at').notNull(),
  consumedAt: timestamptz('consumed_at'), createdAt: timestamptz('created_at').notNull().defaultNow(),
}, table => [
  index().on(table.phoneE164, table.createdAt), index().on(table.userId, table.createdAt),
  check('otp_valid_attempt_count', sql`${table.attempts} BETWEEN 0 AND 5`),
  check('otp_egyptian_phone', sql`${table.phoneE164} ~ '^[+]20(10|11|12|15)[0-9]{8}$'`),
]);

export const otpDeliveries = pgTable('otp_deliveries', {
  challengeId: uuid('challenge_id').primaryKey().references(() => otpChallenges.id, {onDelete: 'cascade'}),
  whatsappStatus: text('whatsapp_status').notNull().default('PENDING'),
  whatsappMessageId: text('whatsapp_message_id').unique(),
  whatsappAcceptedAt: timestamptz('whatsapp_accepted_at'),
  whatsappDeliveredAt: timestamptz('whatsapp_delivered_at'),
  whatsappFailedAt: timestamptz('whatsapp_failed_at'),
  fallbackStatus: text('fallback_status').notNull().default('NONE'),
  fallbackReason: text('fallback_reason'),
  fallbackQueuedAt: timestamptz('fallback_queued_at'),
  fallbackSubmittedAt: timestamptz('fallback_submitted_at'),
  updatedAt: timestamptz('updated_at').notNull().defaultNow(),
}, table => [
  index('otp_deliveries_timeout_pending').on(table.whatsappAcceptedAt)
    .where(sql`${table.whatsappStatus} = 'ACCEPTED' AND ${table.fallbackStatus} = 'NONE'`),
  check('otp_deliveries_whatsapp_status_valid',
    sql`${table.whatsappStatus} IN ('PENDING','ACCEPTED','DELIVERED','REJECTED','FAILED','INCONCLUSIVE','OBSOLETE')`),
  check('otp_deliveries_fallback_status_valid',
    sql`${table.fallbackStatus} IN ('NONE','QUEUED','SUBMITTED','FAILED','SKIPPED')`),
  check('otp_deliveries_fallback_reason_valid',
    sql`${table.fallbackReason} IS NULL OR ${table.fallbackReason} IN ('WHATSAPP_REJECTED','WHATSAPP_DELIVERY_FAILED','WHATSAPP_TIMEOUT')`),
]);

export const listerProfiles = pgTable('lister_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, {onDelete: 'cascade'}),
  displayName: text('display_name').notNull(), agencyName: text('agency_name'), bioAr: text('bio_ar'),
  bioEn: text('bio_en'), commercialRegisterNo: text('commercial_register_no'),
  verifiedAt: timestamptz('verified_at'),
});

export const listerUpgradeRequests = pgTable('lister_upgrade_requests', {
  id: id(), userId: uuid('user_id').notNull().references(() => users.id, {onDelete: 'cascade'}),
  listerType: listerType('lister_type').notNull(), status: text().notNull(),
  reviewedBy: uuid('reviewed_by').references(() => users.id, {onDelete: 'set null'}),
  note: text(), createdAt: timestamptz('created_at').notNull().defaultNow(),
}, table => [index().on(table.userId, table.createdAt)]);

export const auditLogs = pgTable('audit_logs', {
  id: id(), actorId: uuid('actor_id').references(() => users.id, {onDelete: 'set null'}),
  event: text().notNull(), resourceId: uuid('resource_id'), requestId: text('request_id'),
  changes: jsonb(),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
}, table => [index().on(table.actorId, table.createdAt)]);

export const outboxEvents = pgTable('outbox_events', {
  matchCursor: uuid('match_cursor'),
  mailLease: uuid('mail_lease'),
  mailAvailableAt: timestamptz('mail_available_at'),
  mailAttempts: integer('mail_attempts').notNull().default(0),
  id: id(), event: text().notNull(), aggregateId: uuid('aggregate_id').notNull(),
  payload: jsonb().notNull(), createdAt: timestamptz('created_at').notNull().defaultNow(),
  processedAt: timestamptz('processed_at'),
}, table => [
  index('outbox_pending_created_at').on(table.createdAt, table.id).where(sql`${table.processedAt} IS NULL`),
]);

export const idempotencyRecords = pgTable('idempotency_records', {
  id: id(), scope: text().notNull(), keyHash: text('key_hash').notNull(),
  requestHash: text('request_hash').notNull(), resourceId: uuid('resource_id'),
  expiresAt: timestamptz('expires_at').notNull(),
}, table => [unique().on(table.scope, table.keyHash), index().on(table.expiresAt)]);
