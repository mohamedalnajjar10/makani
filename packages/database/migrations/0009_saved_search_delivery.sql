SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."saved_search_delivery_state" AS ENUM('QUEUED', 'SENDING', 'SENT', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."saved_search_trigger" AS ENUM('NEW_MATCH', 'PRICE_DROP');--> statement-breakpoint
CREATE TABLE "saved_search_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"saved_search_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"mail_id" uuid NOT NULL,
	"trigger" "saved_search_trigger" NOT NULL,
	"dedupe_key" text NOT NULL,
	"channel" text DEFAULT 'EMAIL' NOT NULL,
	"price_at_send" bigint NOT NULL,
	"rent_period" text,
	"filters_hash" text NOT NULL,
	"status" "saved_search_delivery_state" DEFAULT 'QUEUED' NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "saved_search_deliveries_saved_search_id_trigger_dedupe_key_channel_unique" UNIQUE("saved_search_id","trigger","dedupe_key","channel"),
	CONSTRAINT "saved_search_deliveries_channel" CHECK ("saved_search_deliveries"."channel" = 'EMAIL'),
	CONSTRAINT "saved_search_deliveries_positive_price" CHECK ("saved_search_deliveries"."price_at_send" > 0)
);
--> statement-breakpoint
CREATE TABLE "saved_search_mail" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"saved_search_id" uuid NOT NULL,
	"group_key" text NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"status" "saved_search_delivery_state" DEFAULT 'QUEUED' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"provider_message_id" text,
	"last_error" text,
	CONSTRAINT "saved_search_mail_saved_search_id_group_key_unique" UNIQUE("saved_search_id","group_key")
);
--> statement-breakpoint
CREATE TABLE "saved_search_publication_receipts" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_search_deliveries" ADD CONSTRAINT "saved_search_deliveries_saved_search_id_saved_searches_id_fk" FOREIGN KEY ("saved_search_id") REFERENCES "public"."saved_searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_deliveries" ADD CONSTRAINT "saved_search_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_deliveries" ADD CONSTRAINT "saved_search_deliveries_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_deliveries" ADD CONSTRAINT "saved_search_deliveries_revision_id_property_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."property_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_deliveries" ADD CONSTRAINT "saved_search_deliveries_mail_id_saved_search_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "public"."saved_search_mail"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_mail" ADD CONSTRAINT "saved_search_mail_saved_search_id_saved_searches_id_fk" FOREIGN KEY ("saved_search_id") REFERENCES "public"."saved_searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_search_publication_receipts" ADD CONSTRAINT "saved_search_publication_receipts_event_id_outbox_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."outbox_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_search_deliveries_mail_id_index" ON "saved_search_deliveries" USING btree ("mail_id");--> statement-breakpoint
CREATE INDEX "saved_search_deliveries_saved_search_id_property_id_sent_at_index" ON "saved_search_deliveries" USING btree ("saved_search_id","property_id","sent_at") WHERE "saved_search_deliveries"."status" = 'SENT';--> statement-breakpoint
CREATE INDEX "saved_search_mail_available_at_id_index" ON "saved_search_mail" USING btree ("available_at","id") WHERE "saved_search_mail"."status" IN ('QUEUED', 'SENDING');