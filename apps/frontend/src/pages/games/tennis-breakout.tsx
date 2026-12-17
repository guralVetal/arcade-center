import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, message } from "antd";
import { SoundOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  TB_BONUSES,
  TB_BONUS_INFO,
  TB_BRICKS,
  TB_BRICK_TYPES,
  TB_DIFFICULTIES,
  TB_MODE_CODES,
  tbDifficulty,
  type SavedGameResult,
  type TbMode,
} from "@pkg/shared";
import { GameControlButtons, GamePageHeader, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { useTennisBreakout } from "../../components/games/tennis-breakout/useTennisBreakout.js";
import { BreakoutCanvas } from "../../components/games/tennis-breakout/BreakoutCanvas.js";
import { BreakoutHud } from "../../components/games/tennis-breakout/BreakoutHud.js";
import { DEFAULT_SOUND, TennisAudio, type SoundSettings } from "../../components/games/tennis-breakout/audio.js";
import {
  GameOverScreen,
  GameSetup,
  LevelCompleteScreen,
  MainMenu,
  PauseMenu,
  SoundSettingsPanel,
  VictoryScreen,
} from "../../components/games/tennis-breakout/screens.js";
import { api } from "../../api/endpoints.js";
import { formatClock } from "../../lib/format-duration.js";

interface Prefs {
  difficulty: number;
  mode: TbMode;
  sound: SoundSettings;
}

export const TB_PREFS_KEY = "games:tennis-breakout:prefs";
const DEFAULT_PREFS: Prefs = { difficulty: 2, mode: "classic", sound: DEFAULT_SOUND };

/** Preferences (difficulty, mode, sound) survive reloads; anything invalid falls back to defaults. */
export const readTbPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(TB_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const prefs: Prefs = { ...DEFAULT_PREFS, ...p, sound: { ...DEFAULT_SOUND, ...p.sound } };
    if (!TB_MODE_CODES.includes(prefs.mode)) prefs.mode = "classic";
    if (!TB_DIFFICULTIES.some((d) => d.level === prefs.difficulty)) prefs.difficulty = 2;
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
  try { localStorage.setItem(TB_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

/** Personal best for one difficulty + mode (records are kept separately for each). */
function useModeBest(difficulty: number, mode: TbMode) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api.games.myStatistics("tennis-breakout", "all", difficulty, undefined, mode)
      .then((s) => { if (!cancelled) setBest(s.bestScore); })
      .catch(() => { if (!cancelled) setBest(0); });
    return () => { cancelled = true; };
  }, [difficulty, mode]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => setBestBeforeGame(best ?? 0), [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

const MOVE_KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const fmt = (n: number) => n.toLocaleString("uk-UA");

export const TennisBreakoutPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readTbPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  const best = useModeBest(prefs.difficulty, prefs.mode);
  const { game, status, save, start, reset, resume, togglePause, input, retrySave, now } = useTennisBreakout(best.onSaved);
  const gameRef = useRef(game);
  gameRef.current = game;

  // --- sound ---
  const audio = useMemo(() => new TennisAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  useEffect(() => {
    if (status === "running" && prefs.sound.musicOn) audio.startMusic();
    else audio.stopMusic();
  }, [audio, status, prefs.sound.musicOn]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);

  // --- input: keys + on-screen buttons, synced to the engine as direction changes ---
  const keys = useRef(new Set<string>());
  const touchDir = useRef<-1 | 0 | 1>(0);
  const syncMove = useCallback(() => {
    let dx = touchDir.current;
    for (const k of keys.current) dx += MOVE_KEYS[k] ?? 0;
    input(dx < 0 ? "left" : dx > 0 ? "right" : "stop");
  }, [input]);
  // Keys released while paused are applied as soon as the game runs again.
  useEffect(() => { if (status === "running" && (keys.current.size > 0 || touchDir.current !== 0)) syncMove(); }, [status, syncMove]);

  const startGame = useCallback(async (p: Prefs = prefs) => {
    audio.unlock();
    best.snapshot();
    try {
      await start({ difficulty: p.difficulty, mode: p.mode });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, prefs, start]);
  const onStart = useCallback(() => void startGame(), [startGame]);
  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);
  const onLaunch = useCallback(() => { audio.unlock(); input("launch"); }, [audio, input]);
  const onRestartLevel = useCallback(() => { resume(); input("restartLevel"); }, [resume, input]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    if (MOVE_KEYS[e.code]) {
      keys.current.add(e.code);
      if (!e.repeat) syncMove();
      return true;
    }
    if (e.code === "Space") {
      if (!e.repeat) onLaunch();
      return true;
    }
    return false;
  }, [syncMove, onLaunch]);
  useGameKeyboard({ status, onStart, onTogglePause, onGameKey });

  useEffect(() => {
    const onUp = (e: KeyboardEvent) => {
      if (keys.current.delete(e.code) && MOVE_KEYS[e.code]) syncMove();
    };
    const onDown = (e: KeyboardEvent) => {
      audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.code === "KeyR" && status === "over") { e.preventDefault(); onStart(); }
    };
    const onBlur = () => keys.current.clear();
    window.addEventListener("keyup", onUp);
    window.addEventListener("keydown", onDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [audio, syncMove, status, onStart]);

  const hold = (dir: -1 | 1) => ({
    onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture?.(e.pointerId); audio.unlock(); touchDir.current = dir; syncMove(); },
    onPointerUp: () => { touchDir.current = 0; syncMove(); },
    onPointerCancel: () => { touchDir.current = 0; syncMove(); },
  });

  // --- view ---
  const active = status !== "idle" ? game : null;
  const stats = active?.stats();
  const score = stats?.score ?? 0;
  const bestShown = Math.max(best.best ?? 0, score);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const locked = isPlaying(status) || status === "starting";

  const recordPlayed = useRef(false);
  useEffect(() => {
    if (status !== "over") { recordPlayed.current = false; return; }
    if (isNewRecord && !recordPlayed.current) {
      recordPlayed.current = true;
      // After the game-over / victory jingle.
      const id = setTimeout(() => audio.newRecord(), 900);
      return () => clearTimeout(id);
    }
  }, [status, isNewRecord, audio]);

  const setup = (
    <GameSetup
      difficulty={prefs.difficulty} mode={prefs.mode} locked={locked}
      onDifficulty={(difficulty) => updatePrefs({ difficulty })} onMode={(mode) => updatePrefs({ mode })}
    />
  );
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;
  const resultProps = stats && {
    stats, best: best.bestBeforeGame, isNewRecord, save, onRetrySave: retrySave, onPlayAgain: onStart,
    onMenu: reset, onGames: () => navigate("/games"),
  };

  const overlay =
    status === "idle" || status === "starting" ? (
      <MainMenu setup={setup} sound={soundPanel} best={best.best} starting={status === "starting"} onPlay={onStart} />
    ) : status === "paused" ? (
      <PauseMenu sound={soundPanel} onResume={onTogglePause} onRestartLevel={onRestartLevel} onMenu={reset} />
    ) : status === "running" && active?.phase === "levelComplete" && active.lastLevel ? (
      <LevelCompleteScreen summary={active.lastLevel} onNext={onLaunch} />
    ) : status === "over" && resultProps ? (
      resultProps.stats.victory ? (
        <VictoryScreen
          {...resultProps}
          onEndless={() => { const next = { ...prefs, mode: "endless" as const }; updatePrefs(next); void startGame(next); }}
        />
      ) : <GameOverScreen {...resultProps} />
    ) : null;

  return (
    <div className="games-page tb-page">
      <GamePageHeader title="Tennis Breakout" status={status} />

      <div className="game-layout tb-layout">
        <div className="game-center tb-center">
          <BreakoutHud
            game={active} best={bestShown} difficulty={active?.settings.difficulty ?? prefs.difficulty}
            mode={active?.settings.mode ?? prefs.mode} status={status} sound={prefs.sound}
            onTogglePause={onTogglePause} onSound={setSound}
          />
          <BreakoutCanvas gameRef={gameRef} status={status} now={now} audio={audio} onLaunch={onLaunch} overlay={overlay} />
          <div className={`tb-touch${status === "running" ? "" : " tb-touch--disabled"}`} aria-label="Сенсорне керування">
            <button type="button" className="tb-btn" aria-label="Вліво" {...hold(-1)}>◀</button>
            <button type="button" className="tb-btn tb-btn--serve" onClick={onLaunch}>Подача</button>
            <button type="button" className="tb-btn" aria-label="Пауза" onClick={onTogglePause}>❚❚</button>
            <button type="button" className="tb-btn" aria-label="Вправо" {...hold(1)}>▶</button>
            <p className="tb-touch__hint">Ведіть пальцем по корту, щоб рухати ракетку · тап — подача</p>
          </div>
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{fmt(score)}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : fmt(bestShown)}</b></div>
            <div className="game-stat"><span>Level</span><b>{active?.level ?? 1}</b></div>
            <div className="game-stat"><span>Difficulty</span><b>{tbDifficulty(active?.settings.difficulty ?? prefs.difficulty).name}</b></div>
            <div className="game-stat"><span>Lives</span><b>{active?.lives ?? tbDifficulty(prefs.difficulty).lives}</b></div>
            <div className="game-stat"><span>Bricks Destroyed</span><b>{stats?.bricksDestroyed ?? 0}</b></div>
            <div className="game-stat"><span>Combo</span><b>×{active?.combo ?? 1} <small>(max ×{stats?.maxCombo ?? 1})</small></b></div>
            <div className="game-stat"><span>Bonuses</span><b>{stats?.bonusesCollected ?? 0}</b></div>
            <div className="game-stat"><span>Game Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={onTogglePause} />
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Налаштування" className="game-panel">{setup}</Card>
          <Card size="small" title="Керування, блоки та бонуси" className="game-panel game-help">
            <ul>
              <li><kbd>←</kbd><kbd>→</kbd><kbd>A</kbd><kbd>D</kbd> або миша — ракетка</li>
              <li><kbd>Space</kbd> або клік — подача</li>
              <li><kbd>P</kbd><kbd>Esc</kbd> — пауза</li>
              <li><kbd>R</kbd> — нова гра після фіналу</li>
              <li>Блоки поспіль за 1,5 с — Combo до ×5</li>
            </ul>
            <div className="tb-legend">
              {TB_BRICK_TYPES.map((t) => (
                <span key={t} title={TB_BRICKS[t].description} style={{ ["--c" as string]: TB_BRICKS[t].color }}>
                  {TB_BRICKS[t].title} {TB_BRICKS[t].required ? `· ${TB_BRICKS[t].points}` : ""}
                </span>
              ))}
            </div>
            <div className="tb-legend">
              {TB_BONUSES.map((b) => (
                <span key={b} title={TB_BONUS_INFO[b].description} style={{ ["--c" as string]: TB_BONUS_INFO[b].color }}>
                  {TB_BONUS_INFO[b].title}
                </span>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
};
