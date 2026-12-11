SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "sponsored_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sponsored_daily" (
	"slot_id" uuid NOT NULL,
	"day" date NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "sponsored_daily_slot_id_day_pk" PRIMARY KEY("slot_id","day")
);
--> statement-breakpoint
CREATE TABLE "sponsored_slots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"gov" integer,
	"city" integer,
	"district" integer,
	"category" integer,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"image_url" text NOT NULL,
	"target_url" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "sponsored_slots_dates" CHECK ("sponsored_slots"."ends_at">"sponsored_slots"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "sponsored_daily" ADD CONSTRAINT "sponsored_daily_slot_id_sponsored_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."sponsored_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsored_slots" ADD CONSTRAINT "sponsored_slots_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sponsored_slots_active_starts_at_ends_at_index" ON "sponsored_slots" USING btree ("active","starts_at","ends_at");