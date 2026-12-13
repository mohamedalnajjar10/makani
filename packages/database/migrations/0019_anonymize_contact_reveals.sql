SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "contact_reveals" DROP CONSTRAINT "contact_reveals_viewer_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "contact_reveals" ALTER COLUMN "viewer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_reveals" ALTER COLUMN "ip_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_reveals" ALTER COLUMN "key_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_viewer_id_users_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
