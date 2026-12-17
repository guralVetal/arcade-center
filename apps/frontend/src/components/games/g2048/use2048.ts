import { useCallback, useEffect, useRef, useState } from "react";
import {
  Game2048,
  game2048EventCodec,
  restoreGame2048,
  type ActiveGameSession,
  type Action2048,
  type Game2048Mode,
  type SavedGameResult,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";
import { api } from "../../../api/endpoints.js";

export interface Options2048 {
  difficulty: number;
  continueAfterWin: boolean;
  mode: Game2048Mode;
}

export type AutosaveState = "idle" | "saving" | "saved" | "error";

/** Debounce for server autosave after moves. */
const AUTOSAVE_DELAY_MS = 800;

/**
 * 2048 on top of the shared game loop, plus server-side progress: every accepted action is
 * auto-saved (debounced) so the game survives reloads; a saved game is restored by replaying
 * its log. LocalStorage is not involved — progress lives on the server.
 */
export function use2048(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<Game2048, Options2048>({
    gameCode: "2048",
    createEngine: (s, opts) => new Game2048({ seed: s.seed, ...opts }),
    buildResult: (game, sessionId) => {
      const s = game.stats();
      return {
        sessionId,
        events: game2048EventCodec.encode(game.events),
        claimed: {
          score: s.score, level: s.level, durationMs: s.durationMs, maxTile: s.maxTile, moves: s.moves,
          merges: s.merges, hintsUsed: s.hintsUsed, undosUsed: s.undosUsed, won: s.won,
        },
      };
    },
    onSaved,
  });
  const { act, game, sessionId, status, now, restore } = session;
  const [autosave, setAutosave] = useState<AutosaveState>("idle");
  const savedCount = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!game || !sessionId || game.over || game.events.length === 0) return;
    if (game.events.length === savedCount.current) return;
    const count = game.events.length;
    setAutosave("saving");
    try {
      await api.games.saveProgress("2048", {
        sessionId,
        events: game2048EventCodec.encode(game.events),
        elapsedMs: Math.max(now(), game.t),
      });
      savedCount.current = count;
      setAutosave("saved");
    } catch {
      setAutosave("error");
    }
  }, [game, sessionId, now]);

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY_MS);
  }, [saveNow]);

  // Save right away when pausing or hiding the tab; clear the timer on unmount.
  useEffect(() => { if (status === "paused") void saveNow(); }, [status, saveNow]);
  useEffect(() => {
    const onHide = () => { if (document.hidden) void saveNow(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.clearTimeout(timer.current);
    };
  }, [saveNow]);

  const perform = useCallback((action: Action2048) => {
    act((g, t) => {
      if (g.input(action, t) && !g.over) scheduleSave();
    });
  }, [act, scheduleSave]);

  /** Rebuilds a saved game from its log and continues it (paused). */
  const resumeSaved = useCallback((saved: ActiveGameSession) => {
    const settings = {
      seed: saved.seed,
      difficulty: Number(saved.settings.difficulty),
      continueAfterWin: saved.settings.continueAfterWin !== false,
      mode: (saved.settings.mode as Game2048Mode) ?? "classic",
    };
    const events = saved.progress ? game2048EventCodec.decode(saved.progress.events) : [];
    const engine = restoreGame2048(settings, events);
    savedCount.current = events.length;
    setAutosave(saved.progress ? "saved" : "idle");
    restore(saved.sessionId, engine, Math.max(saved.progress?.elapsedMs ?? 0, engine.t));
    return engine;
  }, [restore]);

  const startNew = useCallback(async (opts: Options2048) => {
    savedCount.current = 0;
    setAutosave("idle");
    await session.start(opts);
  }, [session]);

  return { ...session, perform, resumeSaved, startNew, autosave };
}
