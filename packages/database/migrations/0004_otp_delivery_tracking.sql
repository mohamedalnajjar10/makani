SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "otp_deliveries" (
	"challenge_id" uuid PRIMARY KEY NOT NULL,
	"whatsapp_status" text DEFAULT 'PENDING' NOT NULL,
	"whatsapp_message_id" text,
	"whatsapp_accepted_at" timestamp with time zone,
	"whatsapp_delivered_at" timestamp with time zone,
	"whatsapp_failed_at" timestamp with time zone,
	"fallback_status" text DEFAULT 'NONE' NOT NULL,
	"fallback_reason" text,
	"fallback_queued_at" timestamp with time zone,
	"fallback_submitted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "otp_deliveries_whatsapp_message_id_unique" UNIQUE("whatsapp_message_id"),
	CONSTRAINT "otp_deliveries_whatsapp_status_valid" CHECK ("otp_deliveries"."whatsapp_status" IN ('PENDING','ACCEPTED','DELIVERED','REJECTED','FAILED','INCONCLUSIVE','OBSOLETE')),
	CONSTRAINT "otp_deliveries_fallback_status_valid" CHECK ("otp_deliveries"."fallback_status" IN ('NONE','QUEUED','SUBMITTED','FAILED','SKIPPED')),
	CONSTRAINT "otp_deliveries_fallback_reason_valid" CHECK ("otp_deliveries"."fallback_reason" IS NULL OR "otp_deliveries"."fallback_reason" IN ('WHATSAPP_REJECTED','WHATSAPP_DELIVERY_FAILED','WHATSAPP_TIMEOUT'))
);
--> statement-breakpoint
ALTER TABLE "otp_deliveries" ADD CONSTRAINT "otp_deliveries_challenge_id_otp_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."otp_challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "otp_deliveries_timeout_pending" ON "otp_deliveries" USING btree ("whatsapp_accepted_at") WHERE "otp_deliveries"."whatsapp_status" = 'ACCEPTED' AND "otp_deliveries"."fallback_status" = 'NONE';