import { useCallback } from "react";
import { CubeLinesGame, encodeEvents, type SavedGameResult, type CubeLinesAction } from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export type { GameStatus as CubeLinesStatus, SaveState } from "../common/useGameSession.js";

export interface CubeLinesOptions {
  startLevel: number;
  autoLevel: boolean;
}

export function useCubeLines(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<CubeLinesGame, CubeLinesOptions>({
    gameCode: "cube-lines",
    createEngine: (s, opts) => new CubeLinesGame({ seed: s.seed, ...opts }),
    buildResult: (game, sessionId) => {
      const s = game.stats();
      return {
        sessionId,
        events: encodeEvents(game.events),
        claimed: { score: s.score, lines: s.lines, level: s.level, durationMs: s.durationMs },
      };
    },
    onSaved,
  });
  const { act: apply } = session;
  const act = useCallback((action: CubeLinesAction) => apply((game, t) => { game.input(action, t); }), [apply]);
  return { ...session, act };
}
