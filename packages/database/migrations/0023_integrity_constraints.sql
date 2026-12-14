SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "viewing_events" DROP CONSTRAINT "viewing_events_slot_id_viewing_slots_id_fk";--> statement-breakpoint
ALTER TABLE "viewing_requests" DROP CONSTRAINT "viewing_requests_confirmed_slot_id_viewing_slots_id_fk";--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_refresh_tokens_id_fk" FOREIGN KEY ("replaced_by") REFERENCES "public"."refresh_tokens"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "refresh_tokens" VALIDATE CONSTRAINT "refresh_tokens_replaced_by_refresh_tokens_id_fk";--> statement-breakpoint
ALTER TABLE "viewing_events" ADD CONSTRAINT "viewing_events_slot_id_viewing_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."viewing_slots"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "viewing_events" VALIDATE CONSTRAINT "viewing_events_slot_id_viewing_slots_id_fk";--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_confirmed_slot_id_viewing_slots_id_fk" FOREIGN KEY ("confirmed_slot_id") REFERENCES "public"."viewing_slots"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "viewing_requests" VALIDATE CONSTRAINT "viewing_requests_confirmed_slot_id_viewing_slots_id_fk";--> statement-breakpoint
ALTER TABLE "compound_leads" ADD CONSTRAINT "compound_leads_valid_fields" CHECK (("compound_leads"."budget_egp" IS NULL OR "compound_leads"."budget_egp">0) AND "compound_leads"."purpose" IN ('SALE','RENT') AND "compound_leads"."status" IN ('NEW','CONTACTED','QUALIFIED','ASSIGNED_TO_PARTNER','CLOSED_WON','CLOSED_LOST')) NOT VALID;--> statement-breakpoint
ALTER TABLE "compound_leads" VALIDATE CONSTRAINT "compound_leads_valid_fields";--> statement-breakpoint
ALTER TABLE "entitlement_ledger" ADD CONSTRAINT "entitlement_ledger_valid_entry" CHECK ("entitlement_ledger"."delta"<>0 AND "entitlement_ledger"."credit_type" IN ('LISTING_SLOT','FEATURE_DAYS','REFRESH') AND "entitlement_ledger"."entry_type" IN ('GRANT','CONSUME','EXPIRE','REVOKE','ADJUST')) NOT VALID;--> statement-breakpoint
ALTER TABLE "entitlement_ledger" VALIDATE CONSTRAINT "entitlement_ledger_valid_entry";--> statement-breakpoint
ALTER TABLE "feature_placements" ADD CONSTRAINT "feature_placements_valid_window_status" CHECK ("feature_placements"."ends_at">"feature_placements"."starts_at" AND "feature_placements"."status" IN ('ACTIVE','ENDED','REVOKED')) NOT VALID;--> statement-breakpoint
ALTER TABLE "feature_placements" VALIDATE CONSTRAINT "feature_placements_valid_window_status";--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_positive_duration_price" CHECK ("plans"."duration_days">0 AND ("plans"."display_price_egp" IS NULL OR "plans"."display_price_egp">=0)) NOT VALID;--> statement-breakpoint
ALTER TABLE "plans" VALIDATE CONSTRAINT "plans_positive_duration_price";--> statement-breakpoint
ALTER TABLE "user_entitlements" ADD CONSTRAINT "user_entitlements_credit_type" CHECK ("user_entitlements"."credit_type" IN ('LISTING_SLOT','FEATURE_DAYS','REFRESH')) NOT VALID;--> statement-breakpoint
ALTER TABLE "user_entitlements" VALIDATE CONSTRAINT "user_entitlements_credit_type";--> statement-breakpoint
ALTER TABLE "user_plan_assignments" ADD CONSTRAINT "assignments_valid_window_revenue" CHECK ("user_plan_assignments"."ends_at">"user_plan_assignments"."starts_at" AND ("user_plan_assignments"."recorded_revenue_egp" IS NULL OR "user_plan_assignments"."recorded_revenue_egp">=0)) NOT VALID;--> statement-breakpoint
ALTER TABLE "user_plan_assignments" VALIDATE CONSTRAINT "assignments_valid_window_revenue";--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_egypt_bounds" CHECK ("cities"."center" IS NULL OR (ST_Y("cities"."center"::geometry) BETWEEN 22 AND 31.7 AND ST_X("cities"."center"::geometry) BETWEEN 24.7 AND 37)) NOT VALID;--> statement-breakpoint
ALTER TABLE "cities" VALIDATE CONSTRAINT "cities_egypt_bounds";--> statement-breakpoint
ALTER TABLE "compounds" ADD CONSTRAINT "compounds_egypt_bounds" CHECK ("compounds"."center" IS NULL OR (ST_Y("compounds"."center"::geometry) BETWEEN 22 AND 31.7 AND ST_X("compounds"."center"::geometry) BETWEEN 24.7 AND 37)) NOT VALID;--> statement-breakpoint
ALTER TABLE "compounds" VALIDATE CONSTRAINT "compounds_egypt_bounds";--> statement-breakpoint
ALTER TABLE "districts" ADD CONSTRAINT "districts_egypt_bounds" CHECK ("districts"."center" IS NULL OR (ST_Y("districts"."center"::geometry) BETWEEN 22 AND 31.7 AND ST_X("districts"."center"::geometry) BETWEEN 24.7 AND 37)) NOT VALID;--> statement-breakpoint
ALTER TABLE "districts" VALIDATE CONSTRAINT "districts_egypt_bounds";--> statement-breakpoint
ALTER TABLE "governorates" ADD CONSTRAINT "governorates_egypt_bounds" CHECK ("governorates"."center" IS NULL OR (ST_Y("governorates"."center"::geometry) BETWEEN 22 AND 31.7 AND ST_X("governorates"."center"::geometry) BETWEEN 24.7 AND 37)) NOT VALID;--> statement-breakpoint
ALTER TABLE "governorates" VALIDATE CONSTRAINT "governorates_egypt_bounds";--> statement-breakpoint
ALTER TABLE "location_aliases" ADD CONSTRAINT "location_alias_supported_locale" CHECK ("location_aliases"."locale" IN ('ar', 'en')) NOT VALID;--> statement-breakpoint
ALTER TABLE "location_aliases" VALIDATE CONSTRAINT "location_alias_supported_locale";--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_positive_bytes" CHECK ("media_assets"."bytes" > 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "media_assets" VALIDATE CONSTRAINT "media_assets_positive_bytes";--> statement-breakpoint
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_valid_decision" CHECK ("moderation_decisions"."decision" IN ('APPROVE','REJECT','REQUEST_CHANGES')) NOT VALID;--> statement-breakpoint
ALTER TABLE "moderation_decisions" VALIDATE CONSTRAINT "moderation_decisions_valid_decision";--> statement-breakpoint
ALTER TABLE "property_revisions" ADD CONSTRAINT "property_revisions_positive_price" CHECK ("property_revisions"."price_egp" IS NULL OR "property_revisions"."price_egp" > 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "property_revisions" VALIDATE CONSTRAINT "property_revisions_positive_price";--> statement-breakpoint
ALTER TABLE "revision_media" ADD CONSTRAINT "revision_media_nonnegative_order" CHECK ("revision_media"."sort_order" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "revision_media" VALIDATE CONSTRAINT "revision_media_nonnegative_order";--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_valid_type" CHECK ("lead_events"."type" IN ('VIEW_PHONE','CALL_CLICK','WHATSAPP_CLICK','SHARE','VIEWING_REQUEST')) NOT VALID;--> statement-breakpoint
ALTER TABLE "lead_events" VALIDATE CONSTRAINT "lead_events_valid_type";--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_valid_status" CHECK ("reports"."status" IN ('OPEN','RESOLVED')) NOT VALID;--> statement-breakpoint
ALTER TABLE "reports" VALIDATE CONSTRAINT "reports_valid_status";--> statement-breakpoint
ALTER TABLE "sponsored_daily" ADD CONSTRAINT "sponsored_daily_nonnegative" CHECK ("sponsored_daily"."impressions">=0 AND "sponsored_daily"."clicks">=0) NOT VALID;--> statement-breakpoint
ALTER TABLE "sponsored_daily" VALIDATE CONSTRAINT "sponsored_daily_nonnegative";
