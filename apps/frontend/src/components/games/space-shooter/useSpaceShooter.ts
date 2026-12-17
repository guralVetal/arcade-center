import { useCallback } from "react";
import {
  SpaceShooterGame,
  spaceEventCodec,
  type SavedGameResult,
  type SpaceAction,
  type SpaceMode,
  type SpaceProgression,
  type SpaceShooterResultInput,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface SpaceShooterOptions {
  difficulty: number;
  mode: SpaceMode;
  progression: SpaceProgression;
}

/** Result payload: the input log + every number the server recomputes from it. */
export const buildSpaceShooterResult = (game: SpaceShooterGame, sessionId: string): SpaceShooterResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: spaceEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, maxWave: s.maxWave,
      asteroidsDestroyed: s.asteroidsDestroyed, enemiesDestroyed: s.enemiesDestroyed, bossesDefeated: s.bossesDefeated,
      bonusesCollected: s.bonusesCollected, damageTaken: s.damageTaken, maxCombo: s.maxCombo, livesLost: s.livesLost,
      weaponsMask: s.weaponsMask,
    },
  };
};

export function useSpaceShooter(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<SpaceShooterGame, SpaceShooterOptions>({
    gameCode: "space-shooter",
    // The browser engine records visual effects for the renderer; the server's replay doesn't.
    createEngine: (s, opts) => new SpaceShooterGame({ seed: s.seed, ...opts }, { fx: true }),
    buildResult: buildSpaceShooterResult,
    onSaved,
  });
  const { act } = session;
  /** Inputs go through the engine at the current game time; no-ops are not recorded. */
  const input = useCallback((action: SpaceAction) => act((game, t) => { game.input(action, t); }), [act]);
  return { ...session, input };
}
