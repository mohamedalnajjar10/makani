SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."saved_search_frequency" AS ENUM('INSTANT', 'DAILY');--> statement-breakpoint
CREATE TABLE "saved_searches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"filters" jsonb NOT NULL,
	"filters_hash" text NOT NULL,
	"locale" text NOT NULL,
	"frequency" "saved_search_frequency" NOT NULL,
	"notify_price_drops" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_searches_locale" CHECK ("saved_searches"."locale" IN ('ar', 'en')),
	CONSTRAINT "saved_searches_name_length" CHECK (char_length("saved_searches"."name") BETWEEN 1 AND 80)
);
--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_searches_user_id_id_index" ON "saved_searches" USING btree ("user_id","id");