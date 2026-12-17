import { useCallback } from "react";
import {
  PinballGame,
  pbEventCodec,
  type PbAction,
  type PbMode,
  type PinballResultInput,
  type SavedGameResult,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface PinballOptions {
  table: number;
  mode: PbMode;
}

/** Result payload: the button log + every number the server recomputes from it. */
export const buildPinballResult = (game: PinballGame, sessionId: string): PinballResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: pbEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, ballsPlayed: s.ballsPlayed,
      ballsLost: s.ballsLost, bumpersHit: s.bumpersHit, targetsHit: s.targetsHit, rampsCompleted: s.rampsCompleted,
      missionsCompleted: s.missionsCompleted, maxCombo: s.maxCombo, maxComboChain: s.maxComboChain, extraBalls: s.extraBalls,
    },
  };
};

/**
 * Pinball on top of the shared game loop: server session, pausable game clock (a pause freezes
 * game time, so resuming never produces a jump), fixed-step `advance` every animation frame and
 * automatic result submission when the game ends.
 */
export function usePinball(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<PinballGame, PinballOptions>({
    gameCode: "pinball",
    // The browser engine records visual/audio effects; the server's replay doesn't.
    createEngine: (s, opts) => new PinballGame({ seed: s.seed, ...opts }, { fx: true }),
    buildResult: buildPinballResult,
    onSaved,
  });
  const { act } = session;
  /** Inputs go through the engine at the current game time; no-ops are not recorded. */
  const input = useCallback((action: PbAction) => act((game, t) => { game.input(action, t); }), [act]);
  return { ...session, input };
}
