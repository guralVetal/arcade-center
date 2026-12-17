import { useCallback } from "react";
import {
  MinesweeperGame,
  minesweeperEventCodec,
  type MinesweeperAction,
  type MinesweeperMode,
  type SavedGameResult,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface MinesweeperOptions {
  difficulty: number;
  questionMarks: boolean;
  mode: MinesweeperMode;
}

export function useMinesweeper(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<MinesweeperGame, MinesweeperOptions>({
    gameCode: "minesweeper",
    createEngine: (s, opts) => new MinesweeperGame({ seed: s.seed, ...opts }),
    buildResult: (game, sessionId) => {
      const s = game.stats();
      return {
        sessionId,
        events: minesweeperEventCodec.encode(game.events),
        claimed: {
          score: s.score, won: s.won, level: s.level, durationMs: s.durationMs, revealed: s.revealed, flags: s.flags,
        },
      };
    },
    onSaved,
  });
  const { act } = session;
  /** All clicks go through the engine, which ignores invalid ones (no double reveal / scoring). */
  const click = useCallback(
    (action: MinesweeperAction, cell: number) => act((game, t) => { game.input(action, cell, t); }),
    [act],
  );
  return { ...session, click };
}
