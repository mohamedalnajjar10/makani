-- Non-transactional concurrent index migration (executed statement-by-statement outside BEGIN/COMMIT).
-- Ensures zero write-lock downtime on large tables per AGENTS.md #7 and .agents/rules/rule-1.md.

-- Prevent duplicate/overlapping active feature placements per property (F-21)
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "feature_placements_single_active_idx"
  ON "feature_placements" ("property_id") WHERE "status" = 'ACTIVE';

-- Outbox worker polling & receipt/deletion indexes (F-08)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "outbox_events_event_created_idx"
  ON "outbox_events" ("event", "created_at", "id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "outbox_events_event_pending_idx"
  ON "outbox_events" ("event", "created_at", "id") WHERE "processed_at" IS NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "outbox_events_aggregate_event_idx"
  ON "outbox_events" ("aggregate_id", "event");

-- Location aliases FK indexes eliminating N+1 sequential scans in listingProjection (F-08)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "location_aliases_governorate_id_idx"
  ON "location_aliases" ("governorate_id") WHERE "governorate_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "location_aliases_city_id_idx"
  ON "location_aliases" ("city_id") WHERE "city_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "location_aliases_district_id_idx"
  ON "location_aliases" ("district_id") WHERE "district_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "location_aliases_compound_id_idx"
  ON "location_aliases" ("compound_id") WHERE "compound_id" IS NOT NULL;

-- High-traffic FK, worker, moderation, and deletion indexes (F-33, F-35)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "property_revisions_property_id_idx"
  ON "property_revisions" ("property_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "property_revisions_submitted_idx"
  ON "property_revisions" ("id") WHERE "state" = 'SUBMITTED';
CREATE INDEX CONCURRENTLY IF NOT EXISTS "properties_editor_id_idx"
  ON "properties" ("editor_id") WHERE "editor_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "properties_category_id_idx"
  ON "properties" ("category_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "properties_live_revision_id_idx"
  ON "properties" ("live_revision_id") WHERE "live_revision_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "properties_created_at_idx"
  ON "properties" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "media_assets_owner_id_idx"
  ON "media_assets" ("owner_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "media_assets_cleanup_pending_idx"
  ON "media_assets" ("created_at")
  WHERE "originals_deleted_at" IS NULL OR ("variants_deleted_at" IS NULL AND ("revoked_at" IS NOT NULL OR "status" IN ('ABANDONED', 'FAILED')));
CREATE INDEX CONCURRENTLY IF NOT EXISTS "feature_placements_active_ends_idx"
  ON "feature_placements" ("ends_at", "id") WHERE "status" = 'ACTIVE';
CREATE INDEX CONCURRENTLY IF NOT EXISTS "lead_events_actor_id_idx"
  ON "lead_events" ("actor_id") WHERE "actor_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "lead_events_property_id_idx"
  ON "lead_events" ("property_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "lead_events_created_at_idx"
  ON "lead_events" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "contact_reveals_viewer_property_idx"
  ON "contact_reveals" ("viewer_id", "property_id") WHERE "viewer_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "contact_reveals_property_id_idx"
  ON "contact_reveals" ("property_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "audit_logs_resource_id_idx"
  ON "audit_logs" ("resource_id") WHERE "resource_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "audit_logs_created_at_idx"
  ON "audit_logs" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "compounds_slug_idx"
  ON "compounds" ("slug");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "compounds_district_id_idx"
  ON "compounds" ("district_id") WHERE "district_id" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "districts_boundary_gist_idx"
  ON "districts" USING gist ("boundary") WHERE "boundary" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "compounds_boundary_gist_idx"
  ON "compounds" USING gist ("boundary") WHERE "boundary" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "saved_searches_created_at_idx"
  ON "saved_searches" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "saved_searches_active_id_idx"
  ON "saved_searches" ("id") WHERE "is_active" = true;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "moderation_decisions_property_id_idx"
  ON "moderation_decisions" ("property_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "moderation_decisions_created_at_idx"
  ON "moderation_decisions" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_created_at_idx"
  ON "users" ("created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "user_plan_assignments_starts_at_idx"
  ON "user_plan_assignments" ("starts_at");
