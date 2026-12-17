import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, message } from "antd";
import { SoundOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  PB_BUMPERS,
  PB_BUMPER_TYPES,
  PB_MODES,
  PB_MODE_CODES,
  PB_TABLES,
  pbTable,
  pbTableUnlocked,
  type PbAction,
  type PbMode,
  type SavedGameResult,
} from "@pkg/shared";
import { GameControlButtons, GamePageHeader, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { usePinball } from "../../components/games/pinball/usePinball.js";
import { PinballTable } from "../../components/games/pinball/PinballTable.js";
import { GameHUD } from "../../components/games/pinball/GameHUD.js";
import { MissionPanel } from "../../components/games/pinball/MissionPanel.js";
import { MobileControls } from "../../components/games/pinball/MobileControls.js";
import { DEFAULT_SOUND, PinballAudio, type SoundSettings } from "../../components/games/pinball/audio.js";
import { PB_KEYS, PinballControls, type PbControl } from "../../components/games/pinball/controls.js";
import {
  BallLostScreen,
  GameOverScreen,
  GameSetup,
  MainMenu,
  PauseMenu,
  SoundSettingsPanel,
} from "../../components/games/pinball/screens.js";
import { api } from "../../api/endpoints.js";
import { formatClock } from "../../lib/format-duration.js";

interface Prefs {
  table: number;
  mode: PbMode;
  sound: SoundSettings;
}

export const PB_PREFS_KEY = "games:pinball:prefs";
const DEFAULT_PREFS: Prefs = { table: 1, mode: "classic", sound: DEFAULT_SOUND };

/** Preferences (table, mode, sound) survive reloads; anything invalid falls back to defaults. */
export const readPbPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(PB_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const prefs: Prefs = { ...DEFAULT_PREFS, ...p, sound: { ...DEFAULT_SOUND, ...p.sound } };
    if (!PB_MODE_CODES.includes(prefs.mode)) prefs.mode = "classic";
    if (!PB_TABLES.some((t) => t.id === prefs.table)) prefs.table = 1;
    const vol = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
    prefs.sound = {
      sfxOn: prefs.sound.sfxOn !== false, musicOn: prefs.sound.musicOn !== false,
      sfxVolume: vol(prefs.sound.sfxVolume, DEFAULT_SOUND.sfxVolume), musicVolume: vol(prefs.sound.musicVolume, DEFAULT_SOUND.musicVolume),
    };
    return prefs;
  } catch {
    return DEFAULT_PREFS;
  }
};
const writePrefs = (p: Prefs) => {
  try { localStorage.setItem(PB_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

/** Personal best for one table + mode (results of different tables / modes aren't compared). */
function useBest(table: number, mode: PbMode) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api.games.myStatistics("pinball", "all", table, undefined, mode)
      .then((s) => { if (!cancelled) setBest(s.bestScore); })
      .catch(() => { if (!cancelled) setBest(0); });
    return () => { cancelled = true; };
  }, [table, mode]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => setBestBeforeGame(best ?? 0), [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

/** Arcade player level (tables unlock with it); null while loading. */
function usePlayerLevel() {
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.profile.progress()
      .then((p) => { if (!cancelled) setLevel(p.progress.level); })
      .catch(() => { if (!cancelled) setLevel(1); });
    return () => { cancelled = true; };
  }, []);
  return level;
}

const fmt = (n: number) => n.toLocaleString("uk-UA");

export const PinballPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readPbPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  const playerLevel = usePlayerLevel();
  // A remembered table that is (no longer) unlocked falls back to the first one.
  const tableId = playerLevel !== null && !pbTableUnlocked(pbTable(prefs.table), playerLevel) ? 1 : prefs.table;
  const best = useBest(tableId, prefs.mode);
  const { game, status, save, start, reset, resume, togglePause, input, retrySave, now } = usePinball(best.onSaved);
  const gameRef = useRef(game);
  gameRef.current = game;
  const table = game?.table ?? pbTable(tableId);

  // --- sound ---
  const audio = useMemo(() => new PinballAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  useEffect(() => audio.setStyle(table.theme.music), [audio, table]);
  useEffect(() => {
    // Music plays only while the ball is in play; a pause stops it.
    if (status === "running" && prefs.sound.musicOn) audio.startMusic();
    else audio.stopMusic();
  }, [audio, status, prefs.sound.musicOn]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);

  // --- input: keys, on-screen buttons and table touches, all through one input manager ---
  const inputRef = useRef(input);
  inputRef.current = input;
  const controls = useMemo(() => new PinballControls((a: PbAction) => inputRef.current(a)), []);
  const press = useCallback((control: PbControl, source: string) => {
    audio.unlock();
    // After a lost ball the launch button continues with the next one.
    if (control === "plunger" && gameRef.current?.phase === "ballLost") { inputRef.current("next"); return; }
    controls.press(control, source);
  }, [audio, controls]);
  const release = useCallback((source: string) => controls.releaseSource(source), [controls]);
  // Buttons released while paused (ignored by the paused game) are applied when it runs again.
  useEffect(() => { if (status === "running" && gameRef.current) controls.sync(gameRef.current); }, [status, controls]);

  const startGame = useCallback(async (p: Prefs = prefs) => {
    audio.unlock();
    best.snapshot();
    controls.releaseAll();
    try {
      await start({ table: tableId, mode: p.mode });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, controls, prefs, start, tableId]);
  const onStart = useCallback(() => void startGame(), [startGame]);
  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);
  const onContinue = useCallback(() => { audio.unlock(); input("next"); }, [audio, input]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    const control = PB_KEYS[e.code];
    if (!control) return false;
    if (!e.repeat) press(control, `key-${e.code}`);
    return true;
  }, [press]);
  useGameKeyboard({ status, onStart, onTogglePause, onGameKey });

  useEffect(() => {
    const onUp = (e: KeyboardEvent) => { if (PB_KEYS[e.code]) controls.releaseSource(`key-${e.code}`); };
    const onDown = (e: KeyboardEvent) => {
      audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.code === "KeyR" && status === "over") { e.preventDefault(); onStart(); }
    };
    // Focus lost / tab hidden: every button goes up (no flipper stays stuck raised).
    const onBlur = () => controls.releaseAll();
    const onHide = () => { if (document.hidden) controls.releaseAll(); };
    window.addEventListener("keyup", onUp);
    window.addEventListener("keydown", onDown);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [audio, controls, status, onStart]);

  // --- view ---
  const active = status !== "idle" ? game : null;
  const stats = active?.stats();
  const score = stats?.score ?? 0;
  const bestShown = Math.max(best.best ?? 0, score);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const locked = isPlaying(status) || status === "starting";
  const mode = active?.settings.mode ?? prefs.mode;

  const recordPlayed = useRef(false);
  useEffect(() => {
    if (status !== "over") { recordPlayed.current = false; return; }
    if (isNewRecord && !recordPlayed.current) {
      recordPlayed.current = true;
      const id = setTimeout(() => audio.newRecord(), 900);
      return () => clearTimeout(id);
    }
  }, [status, isNewRecord, audio]);
  useEffect(() => {
    if (save.state === "saved" && save.saved.progression?.leveledUp) audio.levelUp();
  }, [save, audio]);

  const setup = (
    <GameSetup
      table={tableId} mode={prefs.mode} locked={locked} playerLevel={playerLevel}
      onTable={(t) => updatePrefs({ table: t })} onMode={(m) => updatePrefs({ mode: m })}
    />
  );
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;

  const overlay =
    status === "idle" || status === "starting" ? (
      <MainMenu setup={setup} sound={soundPanel} best={best.best} starting={status === "starting"} onPlay={onStart} />
    ) : status === "paused" ? (
      <PauseMenu sound={soundPanel} onResume={onTogglePause} onRestart={onStart} onMenu={reset} />
    ) : status === "running" && active?.phase === "ballLost" && !active.unlimitedBalls ? (
      <BallLostScreen balls={active.balls} onContinue={onContinue} />
    ) : status === "over" && stats ? (
      <GameOverScreen
        stats={stats} best={best.bestBeforeGame} isNewRecord={isNewRecord} save={save} onRetrySave={retrySave}
        onPlayAgain={onStart} onMenu={reset} onGames={() => navigate("/games")}
      />
    ) : null;

  return (
    <div className="games-page pb-page">
      <GamePageHeader title="Pinball" status={status} />

      <div className="game-layout pb-layout">
        <div className="game-center pb-center">
          <GameHUD
            game={active} table={table} mode={mode} best={bestShown} status={status} sound={prefs.sound}
            onTogglePause={onTogglePause} onSound={setSound}
          />
          <PinballTable
            gameRef={gameRef} table={table} status={status} now={now} audio={audio}
            onPress={press} onRelease={release} overlay={overlay}
          />
          <MobileControls
            enabled={status === "running"} plungerHeld={!!active?.plungerHeld}
            onPress={press} onRelease={release} onPause={onTogglePause}
          />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{fmt(score)}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : fmt(bestShown)}</b></div>
            <div className="game-stat"><span>Balls</span><b>{active?.unlimitedBalls ? "∞" : active?.balls ?? PB_MODES[prefs.mode].balls}</b></div>
            <div className="game-stat"><span>Multiplier</span><b>×{active?.multiplier ?? 1}</b></div>
            <div className="game-stat"><span>Bumpers</span><b>{stats?.bumpersHit ?? 0}</b></div>
            <div className="game-stat"><span>Targets</span><b>{stats?.targetsHit ?? 0}</b></div>
            <div className="game-stat"><span>Ramps</span><b>{stats?.rampsCompleted ?? 0}</b></div>
            <div className="game-stat"><span>Missions</span><b>{stats?.missionsCompleted ?? 0}</b></div>
            <div className="game-stat"><span>Best Combo</span><b>×{stats?.maxCombo ?? 1}</b></div>
            <div className="game-stat"><span>Game Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={onTogglePause} />
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Стіл і режим" className="game-panel">{setup}</Card>
          <Card size="small" title="Місії" className="game-panel">
            <MissionPanel table={table} mode={mode} game={active} />
          </Card>
          <Card size="small" title="Керування та бампери" className="game-panel game-help">
            <ul>
              <li><kbd>←</kbd><kbd>→</kbd> — фліпери</li>
              <li><kbd>A</kbd><kbd>D</kbd> або <kbd>Z</kbd><kbd>X</kbd> — теж фліпери</li>
              <li><kbd>Space</kbd><kbd>↓</kbd> — утримати й відпустити пуск</li>
              <li><kbd>P</kbd><kbd>Esc</kbd> — пауза</li>
              <li><kbd>R</kbd> — нова гра після фіналу</li>
              <li>Дії поспіль (до 3 с) — Combo ×2 / ×3 / ×4 / ×5</li>
            </ul>
            <div className="pb-legend">
              {PB_BUMPER_TYPES.map((t) => (
                <span key={t} title={PB_BUMPERS[t].description} style={{ ["--c" as string]: PB_BUMPERS[t].color }}>
                  {PB_BUMPERS[t].title} · {PB_BUMPERS[t].points}
                </span>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
};
