SET LOCAL lock_timeout = '3s';--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "match_cursor" uuid;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "mail_lease" uuid;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "mail_available_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "mail_attempts" integer DEFAULT 0 NOT NULL;
