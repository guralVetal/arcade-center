import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ApiError, GameCode, GameResultInput, GameSession, SavedGameResult } from "@pkg/shared";
import { api } from "../../../api/endpoints.js";

export type GameStatus = "idle" | "starting" | "running" | "paused" | "over";

export type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; saved: SavedGameResult }
  | { state: "retryable"; message: string }
  | { state: "rejected"; message: string };

/** What the shared loop needs from a game engine. */
export interface TimedEngine {
  /** Runs the game up to game time `t`; returns true when something changed. */
  advance(t: number): boolean;
  over: boolean;
}

export interface GameSessionConfig<G extends TimedEngine, O> {
  gameCode: GameCode;
  /** Session settings sent to the server when a game starts. */
  createEngine(session: GameSession, options: O): G;
  /** Result payload for the server (replay log + claimed outcome). */
  buildResult(game: G, sessionId: string): GameResultInput;
  /**
   * Unranked games (e.g. a practice mode) that never touch the server: return a local session
   * to play without one — nothing is submitted when such a game ends. Return null to play a
   * normal server-verified game.
   */
  localSession?(options: O): GameSession | null;
  onSaved?(saved: SavedGameResult): void;
}

const pendingKey = (code: GameCode) => `games:${code}:pending-result`;

/**
 * A result that hasn't reached the server yet survives a page reload here and is retried on the
 * next visit. The server is still the only place results are stored.
 */
const readPending = (code: GameCode): GameResultInput | null => {
  try {
    const raw = localStorage.getItem(pendingKey(code));
    return raw ? (JSON.parse(raw) as GameResultInput) : null;
  } catch {
    return null;
  }
};
const writePending = (code: GameCode, p: GameResultInput | null) => {
  try {
    if (p) localStorage.setItem(pendingKey(code), JSON.stringify(p));
    else localStorage.removeItem(pendingKey(code));
  } catch {
    // Storage unavailable (private mode) — the in-memory retry still works.
  }
};

const isApiError = (e: unknown): e is ApiError =>
  typeof e === "object" && e !== null && "error" in e && typeof (e as ApiError).error?.code === "string";

/** Client errors mean the server will never accept this payload — retrying is pointless. */
const isFinalRejection = (e: unknown) =>
  isApiError(e) && ["BAD_REQUEST", "CONFLICT", "NOT_FOUND", "FORBIDDEN", "BLOCKED"].includes(e.error.code);

/**
 * The single game loop shared by every game: server session, pausable game clock,
 * requestAnimationFrame-driven `advance`, auto-pause when the tab is hidden, and automatic
 * result submission (with retry) when the game ends. Only one loop runs at a time; it is torn
 * down on pause, game over and unmount, so restarts can't stack timers.
 */
export function useGameSession<G extends TimedEngine, O>(config: GameSessionConfig<G, O>) {
  const cfg = useRef(config);
  cfg.current = config;
  const { gameCode } = config;

  const gameRef = useRef<G | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const [status, setStatus] = useState<GameStatus>("idle");
  const statusRef = useRef<GameStatus>("idle");
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  // Game clock: ms of active play, frozen while paused.
  const clock = useRef({ elapsed: 0, resumedAt: 0 });
  const now = useCallback(() => Math.floor(clock.current.elapsed + (performance.now() - clock.current.resumedAt)), []);

  const updateStatus = useCallback((s: GameStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  const submit = useCallback(async (payload: GameResultInput) => {
    setSave({ state: "saving" });
    writePending(gameCode, payload);
    try {
      const saved = await api.games.submitResult(gameCode, payload);
      writePending(gameCode, null);
      setSave({ state: "saved", saved });
      cfg.current.onSaved?.(saved);
    } catch (e) {
      if (isFinalRejection(e)) {
        writePending(gameCode, null);
        setSave({ state: "rejected", message: isApiError(e) ? e.error.message : "Результат відхилено" });
      } else {
        setSave({ state: "retryable", message: "Не вдалося зберегти результат. Перевірте з'єднання." });
      }
    }
  }, [gameCode]);

  const finish = useCallback(() => {
    const game = gameRef.current;
    if (!game || statusRef.current === "over" || statusRef.current === "idle") return;
    updateStatus("over");
    // Local (unranked) games have no server session — there is nothing to save.
    if (sessionIdRef.current) void submit(cfg.current.buildResult(game, sessionIdRef.current));
  }, [submit, updateStatus]);

  // The one animation loop: runs only while playing.
  useEffect(() => {
    if (status !== "running") return;
    let raf = 0;
    const tick = () => {
      const game = gameRef.current;
      if (game && game.advance(now())) {
        rerender();
        if (game.over) { finish(); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [status, finish, now]);

  const start = useCallback(async (options: O) => {
    if (statusRef.current === "starting") return;
    updateStatus("starting");
    setSave({ state: "idle" });
    try {
      const local = cfg.current.localSession?.(options) ?? null;
      const session = local ?? await api.games.startSession(gameCode, options as never);
      sessionIdRef.current = local ? null : session.sessionId;
      gameRef.current = cfg.current.createEngine(session, options);
      clock.current = { elapsed: 0, resumedAt: performance.now() };
      updateStatus("running");
    } catch (e) {
      gameRef.current = null;
      updateStatus("idle");
      throw e;
    }
  }, [gameCode, updateStatus]);

  /**
   * Continues a saved game (resumable games): the engine was rebuilt from the saved replay log,
   * the clock resumes from the saved game time. Starts paused so the player picks up deliberately.
   * `sessionId` null = a local (unranked) game: nothing is submitted when it ends.
   */
  const restore = useCallback((sessionId: string | null, engine: G, elapsedMs: number) => {
    sessionIdRef.current = sessionId;
    gameRef.current = engine;
    clock.current = { elapsed: elapsedMs, resumedAt: performance.now() };
    setSave({ state: "idle" });
    updateStatus("paused");
  }, [updateStatus]);

  /** Drops the current game and returns to the start screen (nothing is submitted). */
  const reset = useCallback(() => {
    if (statusRef.current === "starting") return;
    gameRef.current = null;
    sessionIdRef.current = null;
    updateStatus("idle");
  }, [updateStatus]);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    clock.current.elapsed = now();
    updateStatus("paused");
  }, [now, updateStatus]);

  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    clock.current.resumedAt = performance.now();
    updateStatus("running");
  }, [updateStatus]);

  const togglePause = useCallback(() => {
    if (statusRef.current === "running") pause();
    else if (statusRef.current === "paused") resume();
  }, [pause, resume]);

  /** Applies a player input at the current game time (ignored unless running). */
  const act = useCallback((apply: (game: G, t: number) => void) => {
    const game = gameRef.current;
    if (!game || statusRef.current !== "running") return;
    apply(game, now());
    rerender();
    if (game.over) finish();
  }, [finish, now]);

  const retrySave = useCallback(() => {
    const pending = readPending(gameCode);
    if (pending) void submit(pending);
  }, [gameCode, submit]);

  // A result left over from a previous visit (network failure / closed tab) is retried once.
  useEffect(() => {
    const pending = readPending(gameCode);
    if (pending) void submit(pending);
  }, [gameCode, submit]);

  // Auto-pause when the tab is hidden so the game doesn't run unattended.
  useEffect(() => {
    const onHide = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", pause);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", pause);
    };
  }, [pause]);

  return {
    game: gameRef.current, sessionId: sessionIdRef.current,
    status, save, start, restore, reset, pause, resume, togglePause, act, retrySave, now,
  };
}
