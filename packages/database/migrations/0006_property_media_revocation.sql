SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "revoked_reason" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "variants_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "property_revisions" ADD COLUMN "rent_period" "rent_period";
