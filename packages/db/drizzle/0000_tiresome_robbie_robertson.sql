CREATE TABLE IF NOT EXISTS "api_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"ip_address" text,
	"called_at" timestamp DEFAULT now(),
	"success" boolean,
	"message" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exchangers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text,
	"buy_rate" numeric,
	"sell_rate" numeric,
	"address" text,
	"work_hours" text,
	"rating" numeric,
	"phone" text,
	"updated_time" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exchangers_euro" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text,
	"buy_rate" numeric,
	"sell_rate" numeric,
	"address" text,
	"work_hours" text,
	"rating" numeric,
	"phone" text,
	"updated_time" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "brent_oil_data" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date,
	"price" numeric,
	"change" numeric,
	"percent" numeric,
	CONSTRAINT "brent_oil_data_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "urals_oil_data" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date,
	"price" numeric,
	"change" numeric,
	"percent" numeric,
	CONSTRAINT "urals_oil_data_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wti_oil_data" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date,
	"price" numeric,
	"change" numeric,
	"percent" numeric,
	CONSTRAINT "wti_oil_data_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"firstname" text,
	"lastname" text,
	"mobile" text,
	"email" text,
	"theme" text,
	"avatar" text,
	"registeredat" timestamp with time zone NOT NULL,
	"lastlogin" timestamp with time zone,
	"accountid" serial NOT NULL,
	"roleid" text,
	"active" boolean DEFAULT true
);
