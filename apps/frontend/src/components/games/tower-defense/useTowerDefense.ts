import { useCallback, useEffect, useRef, useState } from "react";
import {
  TowerDefenseGame,
  TowerDefenseSessionInput,
  tdEventCodec,
  type ActiveGameSession,
  type SavedGameResult,
  type TdAction,
  type TdDifficulty,
  type TdMode,
  type TowerDefenseResultInput,
} from "@pkg/shared";
import { useGameSession } from "../common/useGameSession.js";
import { api } from "../../../api/endpoints.js";

export interface TdOptions {
  mode: TdMode;
  difficulty: TdDifficulty;
  mapId: string;
  challengeId?: string;
}

export type AutosaveState = "idle" | "saving" | "saved" | "error";

/** Debounce for the server autosave after decisions. */
const AUTOSAVE_DELAY_MS = 1500;
/** While a wave runs nothing is decided for a while: save at least this often. */
const AUTOSAVE_INTERVAL_MS = 20_000;

/** Result payload: the decision log + every number the server recomputes from it. */
export const buildTdResult = (game: TowerDefenseGame, sessionId: string): TowerDefenseResultInput => {
  const s = game.stats();
  return {
    sessionId,
    events: tdEventCodec.encode(game.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, wavesCompleted: s.wavesCompleted,
      maxWave: s.maxWave, enemiesKilled: s.enemiesKilled, bossesKilled: s.bossesKilled, enemiesEscaped: s.enemiesEscaped,
      towersBuilt: s.towersBuilt, towersUpgraded: s.towersUpgraded, towersSold: s.towersSold, goldEarned: s.goldEarned,
      goldSpent: s.goldSpent, baseHealthRemaining: s.baseHealthRemaining,
    },
  };
};

/** Session settings of a saved game, validated (anything unexpected → null). */
export const savedSettings = (saved: ActiveGameSession) => {
  const parsed = TowerDefenseSessionInput.safeParse(saved.settings);
  return parsed.success ? parsed.data : null;
};

/**
 * Tower Defense on top of the shared game loop (server session, pausable clock, one rAF loop,
 * auto-pause on a hidden tab, automatic result submission), plus server-side progress: the
 * decision log is auto-saved so an unfinished game survives a reload and is rebuilt by replaying
 * it. The replay log is the save format — the server validates it like a result, so a saved game
 * can't be edited, and a restored game is still one session that is scored exactly once.
 */
export function useTowerDefense(onSaved: (saved: SavedGameResult) => void) {
  const session = useGameSession<TowerDefenseGame, TdOptions>({
    gameCode: "tower-defense",
    // The browser engine records visual / audio effects; the server's replay doesn't.
    createEngine: (s, opts) => new TowerDefenseGame({ seed: s.seed, ...opts }, { fx: true }),
    buildResult: buildTdResult,
    onSaved,
  });
  const { act, game, sessionId, status, now, restore } = session;
  const [autosave, setAutosave] = useState<AutosaveState>("idle");
  const savedCount = useRef(0);
  const savedWave = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const live = useRef({ game, sessionId, now });
  live.current = { game, sessionId, now };

  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    const { game: g, sessionId: id, now: clock } = live.current;
    if (!g || !id || g.over || g.events.length === 0) return;
    if (g.events.length === savedCount.current && g.wavesCompleted === savedWave.current) return;
    const count = g.events.length;
    const waves = g.wavesCompleted;
    setAutosave("saving");
    try {
      await api.games.saveProgress("tower-defense", {
        sessionId: id,
        events: tdEventCodec.encode(g.events),
        elapsedMs: Math.max(clock(), g.t),
      });
      savedCount.current = count;
      savedWave.current = waves;
      setAutosave("saved");
    } catch {
      setAutosave("error");
    }
  }, []);

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY_MS);
  }, [saveNow]);

  // Save when pausing, when a wave is cleared, periodically while playing and when the tab hides.
  useEffect(() => { if (status === "paused") void saveNow(); }, [status, saveNow]);
  const wavesCleared = game?.wavesCompleted ?? 0;
  useEffect(() => { if (wavesCleared > 0) scheduleSave(); }, [wavesCleared, scheduleSave]);
  useEffect(() => {
    if (status !== "running") return;
    const id = window.setInterval(() => void saveNow(), AUTOSAVE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [status, saveNow]);
  useEffect(() => {
    const onHide = () => { if (document.hidden) void saveNow(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.clearTimeout(timer.current);
    };
  }, [saveNow]);

  /** A player decision at the current game time; refused decisions return false. */
  const perform = useCallback((action: TdAction, a = 0, b = 0): boolean => {
    let ok = false;
    act((g, t) => {
      ok = g.input(action, t, a, b);
      if (ok && !g.over) scheduleSave();
    });
    return ok;
  }, [act, scheduleSave]);

  /** Rebuilds a saved game from its log and continues it (paused). */
  const resumeSaved = useCallback((saved: ActiveGameSession): TowerDefenseGame | null => {
    const s = savedSettings(saved);
    if (!s) return null;
    const settings = { seed: saved.seed, mode: s.mode, difficulty: s.difficulty, mapId: s.mapId, ...(s.challengeId ? { challengeId: s.challengeId } : {}) };
    const events = saved.progress ? tdEventCodec.decode(saved.progress.events) : [];
    const elapsed = saved.progress?.elapsedMs ?? 0;
    // Replay the log, then drop the effects it produced (they belong to the past).
    const engine = new TowerDefenseGame(settings, { fx: true });
    for (const e of events) engine.input(e.action, e.t, e.a ?? 0, e.b ?? 0);
    engine.advance(elapsed);
    engine.drainFx();
    savedCount.current = engine.events.length;
    savedWave.current = engine.wavesCompleted;
    setAutosave(saved.progress ? "saved" : "idle");
    restore(saved.sessionId, engine, Math.max(elapsed, engine.t));
    return engine;
  }, [restore]);

  const startNew = useCallback(async (opts: TdOptions) => {
    savedCount.current = 0;
    savedWave.current = 0;
    setAutosave("idle");
    await session.start(opts);
  }, [session]);

  return { ...session, perform, resumeSaved, startNew, autosave, saveNow };
}
