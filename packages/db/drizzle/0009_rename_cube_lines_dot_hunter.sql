-- Renames two games and moves their stored data along:
--   game code "tetris" → "cube-lines", "pacman" → "dot-hunter";
--   CubeLines result detail "tetrises" → "quads";
--   achievements tetris_clear → quad_clear, tetris_master → cube_lines_master,
--   tetris_marathon → cube_lines_marathon (also in the XP ledger's "<scope>:<code>" source ids).
UPDATE "game_sessions" SET "game_code" = 'cube-lines' WHERE "game_code" = 'tetris';
--> statement-breakpoint
UPDATE "game_sessions" SET "game_code" = 'dot-hunter' WHERE "game_code" = 'pacman';
--> statement-breakpoint
UPDATE "game_results" SET "game_code" = 'cube-lines' WHERE "game_code" = 'tetris';
--> statement-breakpoint
UPDATE "game_results" SET "game_code" = 'dot-hunter' WHERE "game_code" = 'pacman';
--> statement-breakpoint
UPDATE "game_results"
SET "details" = ("details" - 'tetrises') || jsonb_build_object('quads', "details" -> 'tetrises')
WHERE "game_code" = 'cube-lines' AND jsonb_typeof("details") = 'object' AND "details" ? 'tetrises';
--> statement-breakpoint
UPDATE "game_achievements"
SET "game_code" = 'cube-lines',
    "achievement_code" = CASE "achievement_code"
      WHEN 'tetris_clear' THEN 'quad_clear'
      WHEN 'tetris_master' THEN 'cube_lines_master'
      WHEN 'tetris_marathon' THEN 'cube_lines_marathon'
      ELSE "achievement_code"
    END
WHERE "game_code" = 'tetris';
--> statement-breakpoint
UPDATE "game_achievements" SET "game_code" = 'dot-hunter' WHERE "game_code" = 'pacman';
--> statement-breakpoint
UPDATE "xp_transactions" SET "game_code" = 'cube-lines' WHERE "game_code" = 'tetris';
--> statement-breakpoint
UPDATE "xp_transactions" SET "game_code" = 'dot-hunter' WHERE "game_code" = 'pacman';
--> statement-breakpoint
UPDATE "xp_transactions"
SET "source_id" = 'cube-lines:' || CASE split_part("source_id", ':', 2)
      WHEN 'tetris_clear' THEN 'quad_clear'
      WHEN 'tetris_master' THEN 'cube_lines_master'
      WHEN 'tetris_marathon' THEN 'cube_lines_marathon'
      ELSE split_part("source_id", ':', 2)
    END,
    "description" = replace(replace("description", '«Tetris!»', '«Quad!»'), '«Tetris Master»', '«CubeLines Master»')
WHERE "source_type" = 'achievement' AND "source_id" LIKE 'tetris:%';
--> statement-breakpoint
UPDATE "xp_transactions"
SET "source_id" = 'dot-hunter:' || split_part("source_id", ':', 2)
WHERE "source_type" = 'achievement' AND "source_id" LIKE 'pacman:%';
