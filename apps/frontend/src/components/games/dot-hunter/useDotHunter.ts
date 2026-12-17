import { useCallback } from "react";
import {
  DotHunterGame,
  dhEventCodec,
  type DotHunterResultInput,
  type DhAction,
  type DhMode,
  type SavedGameResult,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface DotHunterOptions {
  difficulty: number;
  mode: DhMode;
}

/** Result payload: the input log + every number the server recomputes from it. */
export const buildDotHunterResult = (game: DotHunterGame, sessionId: string): DotHunterResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: dhEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, levelsCompleted: s.levelsCompleted,
      livesLost: s.livesLost, livesRemaining: s.livesRemaining, dotsCollected: s.dotsCollected,
      powerPelletsCollected: s.powerPelletsCollected, ghostsEaten: s.ghostsEaten, bonusesCollected: s.bonusesCollected,
      maxGhostCombo: s.maxGhostCombo, perfectLevels: s.perfectLevels, perfectCollections: s.perfectCollections,
    },
  };
};

/**
 * DotHunter on top of the shared game loop: server session, pausable clock (pausing freezes
 * every timer, since the engine only advances with game time), fixed-step `advance` every
 * animation frame, automatic result submission when the game ends.
 */
export function useDotHunter(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<DotHunterGame, DotHunterOptions>({
    gameCode: "dot-hunter",
    // The browser engine records visual/audio effects; the server's replay doesn't.
    createEngine: (s, opts) => new DotHunterGame({ seed: s.seed, ...opts }, { fx: true }),
    buildResult: buildDotHunterResult,
    onSaved,
  });
  const { act } = session;
  /** Inputs go through the engine at the current game time; no-ops are not recorded. */
  const input = useCallback((action: DhAction) => act((game, t) => { game.input(action, t); }), [act]);
  return { ...session, input };
}
