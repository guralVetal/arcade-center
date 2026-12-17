import { useCallback } from "react";
import {
  TennisBreakoutGame,
  tbEventCodec,
  type SavedGameResult,
  type TbAction,
  type TbMode,
  type TennisBreakoutResultInput,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface TennisBreakoutOptions {
  difficulty: number;
  mode: TbMode;
}

/** Result payload: the input log + every number the server recomputes from it. */
export const buildTennisBreakoutResult = (game: TennisBreakoutGame, sessionId: string): TennisBreakoutResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: tbEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, bricksDestroyed: s.bricksDestroyed,
      levelsCompleted: s.levelsCompleted, perfectLevels: s.perfectLevels, livesLost: s.livesLost,
      livesRemaining: s.livesRemaining, bonusesCollected: s.bonusesCollected, maxCombo: s.maxCombo,
      fastestLevelMs: s.fastestLevelMs,
    },
  };
};

/**
 * Tennis Breakout on top of the shared game loop: server session, pausable clock, fixed-step
 * `advance` every animation frame, automatic result submission when the game ends.
 */
export function useTennisBreakout(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<TennisBreakoutGame, TennisBreakoutOptions>({
    gameCode: "tennis-breakout",
    // The browser engine records visual/audio effects; the server's replay doesn't.
    createEngine: (s, opts) => new TennisBreakoutGame({ seed: s.seed, ...opts }, { fx: true }),
    buildResult: buildTennisBreakoutResult,
    onSaved,
  });
  const { act } = session;
  /** Inputs go through the engine at the current game time; no-ops are not recorded. */
  const input = useCallback((action: TbAction, x?: number) => act((game, t) => { game.input(action, t, x); }), [act]);
  return { ...session, input };
}
