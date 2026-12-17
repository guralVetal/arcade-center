ALTER TABLE "game_sessions" ADD COLUMN "progress" jsonb;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD COLUMN "progress_updated_at" timestamp with time zone;