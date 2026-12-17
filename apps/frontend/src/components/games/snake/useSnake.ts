import { useCallback } from "react";
import { SnakeGame, snakeEventCodec, type SavedGameResult, type SnakeDirection, type SnakeMode } from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface SnakeOptions {
  startLevel: number;
  autoLevel: boolean;
  mode: SnakeMode;
}

export function useSnake(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<SnakeGame, SnakeOptions>({
    gameCode: "snake",
    createEngine: (s, opts) => new SnakeGame({ seed: s.seed, ...opts }),
    buildResult: (game, sessionId) => {
      const s = game.stats();
      return {
        sessionId,
        events: snakeEventCodec.encode(game.events),
        claimed: {
          score: s.score, level: s.level, durationMs: s.durationMs,
          foodEaten: s.foodEaten, bonusEaten: s.bonusEaten, maxLength: s.maxLength,
        },
      };
    },
    onSaved,
  });
  const { act } = session;
  /** Turn requests go through the engine, which rejects reversals and caps buffered turns. */
  const turn = useCallback((dir: SnakeDirection) => act((game, t) => { game.input(dir, t); }), [act]);
  return { ...session, turn };
}
