SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "compound_leads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"compound_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"budget_egp" bigint,
	"unit_type" text NOT NULL,
	"purpose" text NOT NULL,
	"status" text DEFAULT 'NEW' NOT NULL,
	"assignee" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"key_hash" text NOT NULL,
	"request_hash" text NOT NULL,
	CONSTRAINT "compound_leads_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "entitlement_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"credit_type" text NOT NULL,
	"entry_type" text NOT NULL,
	"delta" integer NOT NULL,
	"assignment_id" uuid NOT NULL,
	"activity_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	CONSTRAINT "entitlement_ledger_activity_key_unique" UNIQUE("activity_key")
);
--> statement-breakpoint
CREATE TABLE "feature_placements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"property_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"grant_entry_id" uuid NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"property_id" uuid,
	"phone" text NOT NULL,
	"agency" text,
	"note" text,
	"status" text DEFAULT 'NEW' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"key_hash" text NOT NULL,
	"request_hash" text NOT NULL,
	CONSTRAINT "plan_requests_user_id_key_hash_unique" UNIQUE("user_id","key_hash"),
	CONSTRAINT "plan_requests_status" CHECK ("plan_requests"."status" IN ('NEW','ACTIVATED','DECLINED'))
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"display_price_egp" bigint,
	"duration_days" smallint NOT NULL,
	"listing_slots" integer NOT NULL,
	"feature_days" integer NOT NULL,
	"refresh_credits" integer NOT NULL,
	"includes_verified_badge" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "plans_code_unique" UNIQUE("code"),
	CONSTRAINT "plans_nonnegative_credits" CHECK ("plans"."listing_slots">=0 AND "plans"."feature_days">=0 AND "plans"."refresh_credits">=0)
);
--> statement-breakpoint
CREATE TABLE "user_entitlements" (
	"user_id" uuid NOT NULL,
	"credit_type" text NOT NULL,
	"balance" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_entitlements_user_id_credit_type_pk" PRIMARY KEY("user_id","credit_type"),
	CONSTRAINT "entitlement_nonnegative" CHECK ("user_entitlements"."balance">=0)
);
--> statement-breakpoint
CREATE TABLE "user_plan_assignments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"plan_snapshot" jsonb NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"external_ref" text,
	"activation_key" text NOT NULL,
	CONSTRAINT "user_plan_assignments_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "assignments_status" CHECK ("user_plan_assignments"."status" IN ('ACTIVE','EXPIRED','REVOKED'))
);
--> statement-breakpoint
ALTER TABLE "compound_leads" ADD CONSTRAINT "compound_leads_compound_id_compounds_id_fk" FOREIGN KEY ("compound_id") REFERENCES "public"."compounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_ledger" ADD CONSTRAINT "entitlement_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_ledger" ADD CONSTRAINT "entitlement_ledger_assignment_id_user_plan_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."user_plan_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement_ledger" ADD CONSTRAINT "entitlement_ledger_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_placements" ADD CONSTRAINT "feature_placements_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_placements" ADD CONSTRAINT "feature_placements_assignment_id_user_plan_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."user_plan_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_placements" ADD CONSTRAINT "feature_placements_grant_entry_id_entitlement_ledger_id_fk" FOREIGN KEY ("grant_entry_id") REFERENCES "public"."entitlement_ledger"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_entitlements" ADD CONSTRAINT "user_entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_plan_assignments" ADD CONSTRAINT "user_plan_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_plan_assignments" ADD CONSTRAINT "user_plan_assignments_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_plan_assignments" ADD CONSTRAINT "user_plan_assignments_request_id_plan_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."plan_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_plan_assignments" ADD CONSTRAINT "user_plan_assignments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "compound_leads_compound_id_id_index" ON "compound_leads" USING btree ("compound_id","id");--> statement-breakpoint
CREATE INDEX "compound_leads_status_id_index" ON "compound_leads" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "entitlement_ledger_user_id_id_index" ON "entitlement_ledger" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "entitlement_ledger_assignment_id_credit_type_index" ON "entitlement_ledger" USING btree ("assignment_id","credit_type");--> statement-breakpoint
CREATE INDEX "feature_placements_property_id_status_ends_at_index" ON "feature_placements" USING btree ("property_id","status","ends_at");--> statement-breakpoint
CREATE INDEX "feature_placements_assignment_id_index" ON "feature_placements" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "plan_requests_user_id_id_index" ON "plan_requests" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "plan_requests_status_id_index" ON "plan_requests" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "user_plan_assignments_user_id_id_index" ON "user_plan_assignments" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "user_plan_assignments_status_ends_at_index" ON "user_plan_assignments" USING btree ("status","ends_at");
--> statement-breakpoint
INSERT INTO plans (code,name_ar,name_en,display_price_egp,duration_days,listing_slots,feature_days,refresh_credits,includes_verified_badge) VALUES
  ('FREE','مجانية','Free',0,30,0,0,0,false),
  ('BROKER_BASIC','أساسية','Basic',NULL,30,10,7,5,false),
  ('BROKER_AGENCY','وكالة','Agency',NULL,30,30,30,20,true),
  ('FEATURE_7D','تمييز ٧ أيام','7-day spotlight',NULL,7,0,7,0,false),
  ('FEATURE_30D','تمييز ٣٠ يوماً','30-day spotlight',NULL,30,0,30,0,false)
ON CONFLICT (code) DO NOTHING;
