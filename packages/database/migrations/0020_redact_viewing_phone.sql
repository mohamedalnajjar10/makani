SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "viewing_requests" ALTER COLUMN "contact_phone" DROP NOT NULL;
--> statement-breakpoint
UPDATE "viewing_requests" AS viewing
SET "contact_phone" = NULL, "message" = NULL
FROM "users" AS seeker
WHERE seeker."id" = viewing."seeker_id"
  AND seeker."status" = 'DELETED'
  AND (viewing."contact_phone" IS NOT NULL OR viewing."message" IS NOT NULL);
