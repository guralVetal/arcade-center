CREATE TABLE IF NOT EXISTS "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text
);
--> statement-breakpoint
-- roleid was text and unused (verified all NULL). Drop + re-add as integer to avoid USING-clause cast.
ALTER TABLE "users" DROP COLUMN "roleid";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "roleid" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blockedat" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blockedreason" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "roles_code_unique" ON "roles" USING btree ("code");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "users" ADD CONSTRAINT "users_roleid_roles_id_fk" FOREIGN KEY ("roleid") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
