import { useCallback, useEffect, useRef, useState } from "react";
import {
  SudokuGame,
  restoreSudoku,
  sudokuEventCodec,
  type ActiveGameSession,
  type GameResultInput,
  type SavedGameResult,
  type SudokuAction,
  type SudokuCheckMode,
  type SudokuMode,
  type SudokuSettings,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";
import { api } from "../../../api/endpoints.js";

export interface SudokuOptions {
  mode: SudokuMode;
  difficulty: number;
  checkMode: SudokuCheckMode;
  autoRemoveNotes: boolean;
  /** Practice only: the locally generated puzzle (ranked puzzles come from the server). */
  puzzle?: string;
}

export type AutosaveState = "idle" | "saving" | "saved" | "error";

/** Debounce for autosave after inputs. */
const AUTOSAVE_DELAY_MS = 800;
/** Practice games (and nothing ranked) are kept in the browser. */
export const PRACTICE_SAVE_KEY = "games:sudoku:practice";

export interface PracticeSave {
  settings: SudokuSettings;
  events: string;
  elapsedMs: number;
  savedAt: string;
}

export const readPracticeSave = (): PracticeSave | null => {
  try {
    const raw = localStorage.getItem(PRACTICE_SAVE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PracticeSave;
    return typeof p?.settings?.puzzle === "string" && typeof p.events === "string" ? p : null;
  } catch {
    return null;
  }
};
const writePracticeSave = (p: PracticeSave | null) => {
  try {
    if (p) localStorage.setItem(PRACTICE_SAVE_KEY, JSON.stringify(p));
    else localStorage.removeItem(PRACTICE_SAVE_KEY);
  } catch {
    // Storage unavailable (private mode) — the game just isn't resumable.
  }
};

export const settingsFromSession = (s: Record<string, unknown>): SudokuSettings => ({
  puzzle: String(s.puzzle),
  difficulty: Number(s.difficulty),
  mode: (s.mode as SudokuMode) ?? "classic",
  checkMode: s.checkMode === "onDemand" ? "onDemand" : "instant",
  autoRemoveNotes: s.autoRemoveNotes !== false,
});

export const buildSudokuResult = (game: SudokuGame, sessionId: string): GameResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: sudokuEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, won: s.won,
      mistakes: s.mistakes, hintsUsed: s.hintsUsed, moves: s.moves,
    },
  };
};

/**
 * Sudoku on top of the shared game loop. Ranked games (Classic, Daily) are server sessions whose
 * progress is auto-saved on the server (replayed and validated there); Practice is local — no
 * session, autosaved in localStorage, never submitted.
 */
export function useSudoku(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<SudokuGame, SudokuOptions>({
    gameCode: "sudoku",
    createEngine: (s) => new SudokuGame(settingsFromSession(s.settings)),
    buildResult: buildSudokuResult,
    localSession: (o) => (o.mode === "practice"
      ? { sessionId: "00000000-0000-4000-8000-000000000000", gameCode: "sudoku", seed: 0, settings: { ...o }, startedAt: new Date().toISOString() }
      : null),
    onSaved,
  });
  const { act, game, sessionId, status, now, restore } = session;
  const [autosave, setAutosave] = useState<AutosaveState>("idle");
  const savedCount = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!game) return;
    if (game.over) {
      if (!game.ranked) writePracticeSave(null);
      return;
    }
    if (game.events.length === 0 || game.events.length === savedCount.current) return;
    const count = game.events.length;
    const events = sudokuEventCodec.encode(game.events);
    const elapsedMs = Math.max(now(), game.t);
    if (!sessionId) {
      writePracticeSave({ settings: game.settings, events, elapsedMs, savedAt: new Date().toISOString() });
      savedCount.current = count;
      setAutosave("saved");
      return;
    }
    setAutosave("saving");
    try {
      await api.games.saveProgress("sudoku", { sessionId, events, elapsedMs });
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

  // Save right away when pausing, hiding the tab or finishing; clear the timer on unmount.
  useEffect(() => { if (status === "paused" || status === "over") void saveNow(); }, [status, saveNow]);
  useEffect(() => {
    const onHide = () => { if (document.hidden) void saveNow(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      window.clearTimeout(timer.current);
    };
  }, [saveNow]);

  /** Applies an input; returns the game (for sound feedback) when it was accepted. */
  const perform = useCallback((action: SudokuAction, cell?: number, digit?: number): boolean => {
    let ok = false;
    act((g, t) => {
      ok = g.input(action, t, cell, digit);
      if (ok && !g.over) scheduleSave();
    });
    return ok;
  }, [act, scheduleSave]);

  /** Continues a saved server game (paused). */
  const resumeSaved = useCallback((saved: ActiveGameSession) => {
    const events = saved.progress ? sudokuEventCodec.decode(saved.progress.events) : [];
    const engine = restoreSudoku(settingsFromSession(saved.settings), events);
    savedCount.current = events.length;
    setAutosave(saved.progress ? "saved" : "idle");
    restore(saved.sessionId, engine, Math.max(saved.progress?.elapsedMs ?? 0, engine.t));
    return engine;
  }, [restore]);

  /** Continues the locally saved Practice game (paused). */
  const resumePractice = useCallback((saved: PracticeSave) => {
    const engine = restoreSudoku({ ...saved.settings, mode: "practice" }, sudokuEventCodec.decode(saved.events));
    savedCount.current = engine.events.length;
    setAutosave("saved");
    restore(null, engine, Math.max(saved.elapsedMs, engine.t));
    return engine;
  }, [restore]);

  /**
   * After a ranked game ended at the mistake limit: keep playing the same board as Practice
   * (unlimited mistakes, not ranked). The ranked result was already submitted as a loss.
   */
  const continueAsPractice = useCallback((from: SudokuGame) => {
    const events = from.events.filter((e) => e.action !== "quit");
    const engine = restoreSudoku({ ...from.settings, mode: "practice" }, events);
    savedCount.current = 0;
    setAutosave("idle");
    restore(null, engine, engine.t);
    return engine;
  }, [restore]);

  const startNew = useCallback(async (opts: SudokuOptions) => {
    savedCount.current = 0;
    setAutosave("idle");
    if (opts.mode === "practice") writePracticeSave(null);
    await session.start(opts);
  }, [session]);

  const discardPractice = useCallback(() => writePracticeSave(null), []);

  return { ...session, perform, resumeSaved, resumePractice, continueAsPractice, startNew, discardPractice, autosave };
}
