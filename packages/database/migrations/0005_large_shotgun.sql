SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."property_state" AS ENUM('DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'REJECTED', 'PUBLISHED', 'SOLD', 'RENTED', 'EXPIRED', 'ARCHIVED', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."property_media_state" AS ENUM('INTENT', 'UPLOADED', 'READY', 'FAILED', 'ABANDONED');--> statement-breakpoint
CREATE TYPE "public"."revision_state" AS ENUM('EDITING', 'SUBMITTED', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'SUPERSEDED', 'WITHDRAWN');--> statement-breakpoint
CREATE SEQUENCE "public"."property_ref" INCREMENT BY 7 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10000 CACHE 1;--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"uploaded_for" uuid NOT NULL,
	"status" "property_media_state" DEFAULT 'INTENT' NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"blurhash" text,
	"phash" text,
	"duplicate" boolean DEFAULT false NOT NULL,
	"originals_deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_decisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"moderator_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"reason" text,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_decisions_revision_id_unique" UNIQUE("revision_id")
);
--> statement-breakpoint
CREATE TABLE "moderation_locks" (
	"revision_id" uuid PRIMARY KEY NOT NULL,
	"moderator_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "properties" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid NOT NULL,
	"ref" text DEFAULT 'EG-' || nextval('property_ref')::text NOT NULL,
	"category_id" smallint NOT NULL,
	"purpose" "listing_purpose" NOT NULL,
	"status" "property_state" DEFAULT 'DRAFT' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"live_revision_id" uuid,
	"editor_id" uuid,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "properties_ref_unique" UNIQUE("ref"),
	CONSTRAINT "properties_published_reference" CHECK ("properties"."status" <> 'PUBLISHED' OR ("properties"."live_revision_id" IS NOT NULL AND "properties"."expires_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "property_publication" (
	"property_id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"projection" jsonb,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "property_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"state" "revision_state" DEFAULT 'EDITING' NOT NULL,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"public_location" jsonb,
	"price_egp" bigint,
	"content_hash" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_revisions_id_property_id_unique" UNIQUE("id","property_id")
);
--> statement-breakpoint
CREATE TABLE "property_status_history" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"revision_id" uuid,
	"version" integer NOT NULL,
	"from_status" "property_state",
	"to_status" "property_state" NOT NULL,
	"action" text NOT NULL,
	"actor_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_status_history_property_id_version_unique" UNIQUE("property_id","version")
);
--> statement-breakpoint
CREATE TABLE "revision_media" (
	"revision_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "revision_media_revision_id_media_id_pk" PRIMARY KEY("revision_id","media_id"),
	CONSTRAINT "revision_media_revision_id_sort_order_unique" UNIQUE("revision_id","sort_order")
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_for_property_revisions_id_fk" FOREIGN KEY ("uploaded_for") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_moderator_id_users_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_revision_id_property_id_property_revisions_id_property_id_fk" FOREIGN KEY ("revision_id","property_id") REFERENCES "public"."property_revisions"("id","property_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_locks" ADD CONSTRAINT "moderation_locks_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_locks" ADD CONSTRAINT "moderation_locks_moderator_id_users_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_live_revision_id_property_revisions_id_fk" FOREIGN KEY ("live_revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_editor_id_property_revisions_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_publication" ADD CONSTRAINT "property_publication_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_revisions" ADD CONSTRAINT "property_revisions_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_status_history" ADD CONSTRAINT "property_status_history_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_status_history" ADD CONSTRAINT "property_status_history_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_status_history" ADD CONSTRAINT "property_status_history_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_media" ADD CONSTRAINT "revision_media_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_media" ADD CONSTRAINT "revision_media_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_assets_property_id_index" ON "media_assets" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "media_assets_uploaded_for_index" ON "media_assets" USING btree ("uploaded_for");--> statement-breakpoint
CREATE INDEX "media_assets_status_created_at_index" ON "media_assets" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "properties_owner_id_id_index" ON "properties" USING btree ("owner_id","id");--> statement-breakpoint
CREATE INDEX "properties_expires_at_id_index" ON "properties" USING btree ("expires_at","id") WHERE "properties"."status" = 'PUBLISHED';--> statement-breakpoint
CREATE UNIQUE INDEX "property_active_edit" ON "property_revisions" USING btree ("property_id") WHERE "property_revisions"."state" IN ('EDITING','SUBMITTED','CHANGES_REQUESTED');--> statement-breakpoint
CREATE INDEX "revision_media_media_id_index" ON "revision_media" USING btree ("media_id");