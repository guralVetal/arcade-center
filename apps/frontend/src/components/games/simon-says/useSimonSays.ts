import { useCallback } from "react";
import {
  SimonGame,
  simonEventCodec,
  type SavedGameResult,
  type SimonMode,
  type SimonSaysResultInput,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";

export interface SimonOptions {
  difficulty: number;
  mode: SimonMode;
}

/** Result payload: the input log plus what the client believes the outcome is. */
export const buildSimonResult = (game: SimonGame, sessionId: string): SimonSaysResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: simonEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, roundsCompleted: s.roundsCompleted,
      maxSequence: s.maxSequence, mistakes: s.mistakes, maxCombo: s.maxCombo, correctPresses: s.correctPresses,
      avgReactionMs: s.avgReactionMs, fastestReactionMs: s.fastestReactionMs,
    },
  };
};

/**
 * Simon Says on top of the shared game session (server session, pausable game clock, the single
 * animation loop, auto-pause on a hidden tab, result submission). The engine is the one state
 * machine: it decides whether a press counts, so the view can forward every tap blindly.
 */
export function useSimonSays(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<SimonGame, SimonOptions>({
    gameCode: "simon-says",
    createEngine: (s, opts) => new SimonGame({ seed: s.seed, difficulty: opts.difficulty, mode: opts.mode }),
    buildResult: buildSimonResult,
    onSaved,
  });
  const { act, resume: resumeClock, pause, status } = session;

  /** A button press; ignored by the engine unless it is the player's turn. */
  const press = useCallback((button: number) => act((game, t) => { game.input("press", button, t); }), [act]);

  /**
   * Continue after a pause. The engine is told about it, so an interrupted demonstration starts
   * over for the same round instead of going on from the middle.
   */
  const resume = useCallback(() => {
    resumeClock();
    act((game, t) => { game.input("resume", 0, t); });
  }, [act, resumeClock]);

  const togglePause = useCallback(() => {
    if (status === "running") pause();
    else if (status === "paused") resume();
  }, [status, pause, resume]);

  /** Ends the game now and saves the result (works from the pause menu too). */
  const quit = useCallback(() => {
    resumeClock();
    act((game, t) => { game.input("quit", 0, t); });
  }, [act, resumeClock]);

  return { ...session, press, resume, togglePause, quit };
}
