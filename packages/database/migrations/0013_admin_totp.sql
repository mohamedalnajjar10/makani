SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "admin_step_up" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_totp" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"encrypted_secret" text NOT NULL,
	"verified_at" timestamp with time zone,
	"last_counter" bigint
);
--> statement-breakpoint
ALTER TABLE "admin_step_up" ADD CONSTRAINT "admin_step_up_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_totp" ADD CONSTRAINT "admin_totp_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_step_up_user_id_expires_at_index" ON "admin_step_up" USING btree ("user_id","expires_at");