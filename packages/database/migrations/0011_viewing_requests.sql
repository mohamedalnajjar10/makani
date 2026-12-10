SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."viewing_status" AS ENUM('REQUESTED', 'ALTERNATIVE_PROPOSED', 'CONFIRMED', 'CANCELLED', 'DECLINED');--> statement-breakpoint
CREATE TABLE "viewing_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"request_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"version" integer NOT NULL,
	"slot_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "viewing_events_request_id_version_unique" UNIQUE("request_id","version")
);
--> statement-breakpoint
CREATE TABLE "viewing_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"seeker_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"contact_phone" text NOT NULL,
	"message" text,
	"key_hash" text NOT NULL,
	"request_hash" text NOT NULL,
	"status" "viewing_status" DEFAULT 'REQUESTED' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"round" integer DEFAULT 1 NOT NULL,
	"proposer_id" uuid NOT NULL,
	"confirmed_slot_id" uuid,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "viewing_requests_seeker_id_key_hash_unique" UNIQUE("seeker_id","key_hash")
);
--> statement-breakpoint
CREATE TABLE "viewing_slots" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"request_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"proposed_by" uuid NOT NULL,
	"round" integer NOT NULL,
	CONSTRAINT "viewing_slots_request_id_round_starts_at_unique" UNIQUE("request_id","round","starts_at")
);
--> statement-breakpoint
ALTER TABLE "viewing_events" ADD CONSTRAINT "viewing_events_request_id_viewing_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."viewing_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_events" ADD CONSTRAINT "viewing_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_events" ADD CONSTRAINT "viewing_events_slot_id_viewing_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."viewing_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_seeker_id_users_id_fk" FOREIGN KEY ("seeker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_proposer_id_users_id_fk" FOREIGN KEY ("proposer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_confirmed_slot_id_viewing_slots_id_fk" FOREIGN KEY ("confirmed_slot_id") REFERENCES "public"."viewing_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_requests" ADD CONSTRAINT "viewing_requests_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_slots" ADD CONSTRAINT "viewing_slots_request_id_viewing_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."viewing_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_slots" ADD CONSTRAINT "viewing_slots_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "viewing_requests_seeker_id_id_index" ON "viewing_requests" USING btree ("seeker_id","id");--> statement-breakpoint
CREATE INDEX "viewing_requests_owner_id_id_index" ON "viewing_requests" USING btree ("owner_id","id");