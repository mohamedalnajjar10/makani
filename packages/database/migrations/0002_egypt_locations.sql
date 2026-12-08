SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."location_alias_kind" AS ENUM('SPELLING', 'TRANSLATION', 'ABBREVIATION', 'COLLOQUIAL');--> statement-breakpoint
CREATE TABLE "cities" (
	"id" integer PRIMARY KEY NOT NULL,
	"governorate_id" smallint NOT NULL,
	"slug" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"center" geography(Point,4326),
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cities_governorate_id_slug_unique" UNIQUE("governorate_id","slug"),
	CONSTRAINT "cities_id_governorate_id_unique" UNIQUE("id","governorate_id")
);
--> statement-breakpoint
CREATE TABLE "compounds" (
	"id" integer PRIMARY KEY NOT NULL,
	"city_id" integer NOT NULL,
	"district_id" integer,
	"slug" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"center" geography(Point,4326),
	"is_active" boolean DEFAULT true NOT NULL,
	"boundary" geography(MultiPolygon,4326),
	"developer_name" text,
	CONSTRAINT "compounds_city_id_slug_unique" UNIQUE("city_id","slug"),
	CONSTRAINT "compounds_id_city_id_unique" UNIQUE("id","city_id")
);
--> statement-breakpoint
CREATE TABLE "districts" (
	"id" integer PRIMARY KEY NOT NULL,
	"city_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"center" geography(Point,4326),
	"is_active" boolean DEFAULT true NOT NULL,
	"boundary" geography(MultiPolygon,4326),
	CONSTRAINT "districts_city_id_slug_unique" UNIQUE("city_id","slug"),
	CONSTRAINT "districts_id_city_id_unique" UNIQUE("id","city_id")
);
--> statement-breakpoint
CREATE TABLE "governorates" (
	"id" smallint PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"center" geography(Point,4326),
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "governorates_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "location_aliases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "location_aliases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"governorate_id" smallint,
	"city_id" integer,
	"district_id" integer,
	"compound_id" integer,
	"alias" text NOT NULL,
	"alias_normalized" text NOT NULL,
	"locale" text NOT NULL,
	"kind" "location_alias_kind" NOT NULL,
	CONSTRAINT "location_alias_entity_normalized_locale_unique" UNIQUE NULLS NOT DISTINCT("governorate_id","city_id","district_id","compound_id","alias_normalized","locale"),
	CONSTRAINT "location_alias_exactly_one_parent" CHECK (num_nonnulls("location_aliases"."governorate_id", "location_aliases"."city_id", "location_aliases"."district_id", "location_aliases"."compound_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compounds" ADD CONSTRAINT "compounds_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compounds" ADD CONSTRAINT "compounds_district_id_city_id_districts_id_city_id_fk" FOREIGN KEY ("district_id","city_id") REFERENCES "public"."districts"("id","city_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "districts" ADD CONSTRAINT "districts_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_aliases" ADD CONSTRAINT "location_aliases_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_aliases" ADD CONSTRAINT "location_aliases_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_aliases" ADD CONSTRAINT "location_aliases_district_id_districts_id_fk" FOREIGN KEY ("district_id") REFERENCES "public"."districts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_aliases" ADD CONSTRAINT "location_aliases_compound_id_compounds_id_fk" FOREIGN KEY ("compound_id") REFERENCES "public"."compounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cities_center_index" ON "cities" USING gist ("center");--> statement-breakpoint
CREATE INDEX "compounds_center_index" ON "compounds" USING gist ("center");--> statement-breakpoint
CREATE INDEX "districts_center_index" ON "districts" USING gist ("center");--> statement-breakpoint
CREATE INDEX "governorates_center_index" ON "governorates" USING gist ("center");--> statement-breakpoint
CREATE INDEX "location_aliases_alias_normalized_index" ON "location_aliases" USING gin ("alias_normalized" gin_trgm_ops);