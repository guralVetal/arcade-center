import { useCallback } from "react";
import {
  MEMORY_MODES,
  MemoryGame,
  memoryEventCodec,
  type MemoryMode,
  type MemoryThemeCode,
  type SavedGameResult,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface MemoryOptions {
  difficulty: number;
  theme: MemoryThemeCode;
  mode: MemoryMode;
}

export const isRankedMemoryMode = (mode: MemoryMode): boolean => MEMORY_MODES[mode].ranked;

const LOCAL_SESSION_ID = "00000000-0000-4000-8000-000000000000";
const localSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export function useMemory(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<MemoryGame, MemoryOptions>({
    gameCode: "memory",
    // Practice never reaches the server: a fresh local shuffle, no session, nothing submitted.
    localSession: (opts) => (isRankedMemoryMode(opts.mode) ? null : {
      sessionId: LOCAL_SESSION_ID,
      gameCode: "memory",
      seed: localSeed(),
      settings: { ...opts },
      startedAt: new Date().toISOString(),
    }),
    createEngine: (s, opts) => new MemoryGame({ seed: s.seed, ...opts }),
    buildResult: (game, sessionId) => {
      const s = game.stats();
      return {
        sessionId,
        events: memoryEventCodec.encode(game.events),
        claimed: {
          score: s.score, won: s.won, level: s.level, durationMs: s.durationMs, pairs: s.pairs,
          moves: s.moves, matches: s.matches, misses: s.misses, maxCombo: s.maxCombo, hintsUsed: s.hintsUsed,
        },
      };
    },
    onSaved,
  });
  const { act, resume } = session;
  /** Every input goes through the engine, which ignores invalid ones (third card, found pair…). */
  const flip = useCallback((cell: number) => act((game, t) => { game.input("flip", cell, t); }), [act]);
  const hint = useCallback(() => act((game, t) => { game.input("hint", 0, t); }), [act]);
  /** Ends a started game as a loss (works from pause too); ranked games submit it. */
  const giveUp = useCallback(() => {
    resume();
    act((game, t) => { game.input("giveUp", 0, t); });
  }, [act, resume]);
  return { ...session, flip, hint, giveUp };
}
