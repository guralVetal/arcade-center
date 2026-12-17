CREATE TABLE IF NOT EXISTS "game_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"session_id" uuid NOT NULL,
	"game_code" text NOT NULL,
	"score" integer NOT NULL,
	"level" integer NOT NULL,
	"lines_cleared" integer DEFAULT 0 NOT NULL,
	"difficulty" integer NOT NULL,
	"duration_seconds" integer NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "game_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"game_code" text NOT NULL,
	"seed" bigint NOT NULL,
	"settings" jsonb NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_results" ADD CONSTRAINT "game_results_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_results" ADD CONSTRAINT "game_results_session_id_game_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."game_sessions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "game_results_session_unique" ON "game_results" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_results_game_score_idx" ON "game_results" USING btree ("game_code","score");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_results_game_created_idx" ON "game_results" USING btree ("game_code","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_results_user_game_created_idx" ON "game_results" USING btree ("user_id","game_code","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_sessions_user_game_status_idx" ON "game_sessions" USING btree ("user_id","game_code","status");