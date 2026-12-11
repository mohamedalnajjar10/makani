SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "contact_reveals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"viewer_id" uuid NOT NULL,
	"ip_hash" text NOT NULL,
	"key_hash" text NOT NULL,
	"channel" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_reveals_viewer_id_key_hash_unique" UNIQUE("viewer_id","key_hash"),
	CONSTRAINT "contact_reveals_channel" CHECK ("contact_reveals"."channel" IN ('PHONE', 'WHATSAPP'))
);
--> statement-breakpoint
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_viewer_id_users_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_reveals_viewer_id_created_at_index" ON "contact_reveals" USING btree ("viewer_id","created_at");