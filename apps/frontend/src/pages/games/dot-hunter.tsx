import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, message } from "antd";
import { SoundOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  DH_BONUS_INFO,
  DH_BONUS_KINDS,
  DH_DIFFICULTIES,
  DH_GHOSTS,
  dhDifficulty,
  type DhDir,
  type SavedGameResult,
} from "@pkg/shared";
import { GameControlButtons, GamePageHeader, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { useDotHunter } from "../../components/games/dot-hunter/useDotHunter.js";
import { DotHunterCanvas } from "../../components/games/dot-hunter/DotHunterCanvas.js";
import { DotHunterHud } from "../../components/games/dot-hunter/DotHunterHud.js";
import { DEFAULT_SOUND, DotHunterAudio, type SoundSettings } from "../../components/games/dot-hunter/audio.js";
import {
  DifficultyPicker,
  GameOverScreen,
  LevelCompleteScreen,
  MainMenu,
  PauseMenu,
  ReadyScreen,
  SoundSettingsPanel,
} from "../../components/games/dot-hunter/screens.js";
import { api } from "../../api/endpoints.js";
import { formatClock } from "../../lib/format-duration.js";

interface Prefs {
  difficulty: number;
  sound: SoundSettings;
}

export const DH_PREFS_KEY = "games:dot-hunter:prefs";
const DEFAULT_PREFS: Prefs = { difficulty: 2, sound: DEFAULT_SOUND };

/** Preferences (difficulty, sound) survive reloads; anything invalid falls back to defaults. */
export const readPmPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(DH_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const prefs: Prefs = { ...DEFAULT_PREFS, ...p, sound: { ...DEFAULT_SOUND, ...p.sound } };
    if (!DH_DIFFICULTIES.some((d) => d.level === prefs.difficulty)) prefs.difficulty = 2;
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
  try { localStorage.setItem(DH_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

/** Personal best for one difficulty (records are kept separately for each). */
function useDifficultyBest(difficulty: number) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api.games.myStatistics("dot-hunter", "all", difficulty)
      .then((s) => { if (!cancelled) setBest(s.bestScore); })
      .catch(() => { if (!cancelled) setBest(0); });
    return () => { cancelled = true; };
  }, [difficulty]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => setBestBeforeGame(best ?? 0), [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

const DIR_KEYS: Record<string, DhDir> = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
};
const fmt = (n: number) => n.toLocaleString("uk-UA");

export const DotHunterPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readPmPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  const best = useDifficultyBest(prefs.difficulty);
  const { game, status, save, start, reset, resume, togglePause, input, retrySave, now } = useDotHunter(best.onSaved);
  const gameRef = useRef(game);
  gameRef.current = game;

  // --- sound ---
  const audio = useMemo(() => new DotHunterAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);

  const startGame = useCallback(async () => {
    audio.unlock();
    best.snapshot();
    try {
      await start({ difficulty: prefs.difficulty, mode: "classic" });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, prefs.difficulty, start]);
  const onStart = useCallback(() => void startGame(), [startGame]);
  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);
  /** Space / Start / tap: begin the level or go on to the next one. */
  const onGo = useCallback(() => { audio.unlock(); input("start"); }, [audio, input]);
  const onDir = useCallback((d: DhDir) => { audio.unlock(); input(d); }, [audio, input]);
  const onEnd = useCallback(() => { resume(); input("quit"); }, [resume, input]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    const dir = DIR_KEYS[e.code];
    if (dir) {
      if (!e.repeat) onDir(dir);
      return true;
    }
    if (e.code === "Space") {
      if (!e.repeat) onGo();
      return true;
    }
    return false;
  }, [onDir, onGo]);
  useGameKeyboard({ status, onStart, onTogglePause, onGameKey });

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if ((e.code === "KeyR" || e.code === "Space") && status === "over") { e.preventDefault(); onStart(); }
    };
    window.addEventListener("keydown", onDown);
    return () => window.removeEventListener("keydown", onDown);
  }, [audio, status, onStart]);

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
      const id = setTimeout(() => audio.newRecord(), 1300); // after the game-over jingle
      return () => clearTimeout(id);
    }
  }, [status, isNewRecord, audio]);

  const setup = <DifficultyPicker difficulty={prefs.difficulty} locked={locked} onChange={(difficulty) => updatePrefs({ difficulty })} />;
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;

  const overlay =
    status === "idle" || status === "starting" ? (
      <MainMenu setup={setup} sound={soundPanel} best={best.best} starting={status === "starting"} onPlay={onStart} />
    ) : status === "paused" ? (
      <PauseMenu sound={soundPanel} onResume={onTogglePause} onRestart={onStart} onMenu={reset} onEnd={onEnd} />
    ) : status === "running" && active?.phase === "ready" ? (
      <ReadyScreen level={active.level} onStart={onGo} />
    ) : status === "running" && active?.phase === "levelComplete" && active.lastLevel ? (
      <LevelCompleteScreen summary={active.lastLevel} onNext={onGo} />
    ) : status === "over" && stats ? (
      <GameOverScreen
        stats={stats} best={best.bestBeforeGame} isNewRecord={isNewRecord} save={save} onRetrySave={retrySave}
        onPlayAgain={onStart} onMenu={reset} onGames={() => navigate("/games")}
      />
    ) : null;

  const pad = (dir: DhDir, label: string, glyph: string) => (
    <button
      type="button" className={`dh-pad__btn dh-pad__btn--${dir}`} aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); onDir(dir); }} onContextMenu={(e) => e.preventDefault()}
    >
      {glyph}
    </button>
  );

  return (
    <div className="games-page dh-page">
      <GamePageHeader title="DotHunter" status={status} />

      <div className="game-layout dh-layout">
        <div className="game-center dh-center">
          <DotHunterHud
            game={active} best={bestShown} difficulty={active?.settings.difficulty ?? prefs.difficulty} status={status}
            sound={prefs.sound} onTogglePause={onTogglePause} onSound={setSound}
          />
          <DotHunterCanvas gameRef={gameRef} status={status} now={now} audio={audio} onDir={onDir} onTap={onGo} overlay={overlay} />
          <div className={`dh-touch${status === "running" ? "" : " dh-touch--disabled"}`} aria-label="Сенсорне керування">
            <div className="dh-pad">
              {pad("up", "Вгору", "▲")}
              {pad("left", "Вліво", "◀")}
              <button type="button" className="dh-pad__btn dh-pad__btn--center" aria-label="Пауза" onClick={onTogglePause}>❚❚</button>
              {pad("right", "Вправо", "▶")}
              {pad("down", "Вниз", "▼")}
            </div>
            <p className="dh-touch__hint">Свайп по лабіринту або D-pad — рух · тап — старт</p>
          </div>
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{fmt(score)}</b></div>
            <div className="game-stat"><span>High Score</span><b>{best.best === null ? "…" : fmt(bestShown)}</b></div>
            <div className="game-stat"><span>Level</span><b>{active?.level ?? 1}</b></div>
            <div className="game-stat"><span>Difficulty</span><b>{dhDifficulty(active?.settings.difficulty ?? prefs.difficulty).name}</b></div>
            <div className="game-stat"><span>Lives</span><b>{active?.lives ?? dhDifficulty(prefs.difficulty).lives}</b></div>
            <div className="game-stat"><span>Dots Collected</span><b>{stats?.dotsCollected ?? 0}</b></div>
            <div className="game-stat"><span>Ghosts Eaten</span><b>{stats?.ghostsEaten ?? 0} <small>(combo {stats?.maxGhostCombo ?? 0})</small></b></div>
            <div className="game-stat"><span>Bonuses</span><b>{stats?.bonusesCollected ?? 0}</b></div>
            <div className="game-stat"><span>Game Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={onTogglePause} />
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Налаштування" className="game-panel">{setup}</Card>
          <Card size="small" title="Керування, привиди та бонуси" className="game-panel game-help">
            <ul>
              <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> або <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — рух</li>
              <li><kbd>Space</kbd> — старт / наступний рівень</li>
              <li><kbd>P</kbd><kbd>Esc</kbd> — пауза · <kbd>R</kbd> — нова гра після фіналу</li>
              <li>Точка 10 · енергетична 50 · привиди 200–1600</li>
            </ul>
            <div className="dh-legend">
              {DH_GHOSTS.map((g) => (
                <span key={g.id} title={g.description} style={{ ["--c" as string]: g.color }}>{g.name} · {g.role}</span>
              ))}
            </div>
            <div className="dh-legend">
              {DH_BONUS_KINDS.map((b) => (
                <span key={b} style={{ ["--c" as string]: DH_BONUS_INFO[b].color }}>{DH_BONUS_INFO[b].title} · {DH_BONUS_INFO[b].points}</span>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
};
