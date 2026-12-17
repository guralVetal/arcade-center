import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, message } from "antd";
import { SoundOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  SIMON_MODES,
  SIMON_PLAYABLE_MODES,
  SIMON_TIMING,
  clampSimonLevel,
  simonDifficulty,
  type SavedGameResult,
  type SimonFx,
  type SimonMode,
} from "@pkg/shared";
import { GameControlButtons, GamePageHeader, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { SoundSettingsPanel } from "../../components/games/dot-hunter/screens.js";
import { useSimonSays } from "../../components/games/simon-says/useSimonSays.js";
import { SimonBoard, simonButtonForKey } from "../../components/games/simon-says/SimonBoard.js";
import { SimonHud, SimonStatusBar, formatReaction } from "../../components/games/simon-says/SimonHud.js";
import { DEFAULT_SIMON_SOUND, SimonAudio, type SoundSettings } from "../../components/games/simon-says/audio.js";
import {
  GameOverScreen,
  MainMenu,
  PauseMenu,
  ReadyScreen,
  RoundCompleteBanner,
  SimonSetup,
  WrongBanner,
} from "../../components/games/simon-says/screens.js";
import { api } from "../../api/endpoints.js";
import { formatClock } from "../../lib/format-duration.js";

interface Prefs {
  difficulty: number;
  mode: SimonMode;
  sound: SoundSettings;
}

export const SIMON_PREFS_KEY = "games:simon-says:prefs";
const DEFAULT_PREFS: Prefs = { difficulty: 1, mode: "classic", sound: DEFAULT_SIMON_SOUND };

/** Preferences (difficulty, mode, sound) survive reloads; anything invalid falls back to defaults. */
export const readSimonPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(SIMON_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const vol = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
    const sound = { ...DEFAULT_SIMON_SOUND, ...p.sound };
    return {
      difficulty: clampSimonLevel(Number(p.difficulty) || DEFAULT_PREFS.difficulty),
      mode: p.mode && SIMON_PLAYABLE_MODES.includes(p.mode) ? p.mode : DEFAULT_PREFS.mode,
      sound: {
        sfxOn: sound.sfxOn !== false, musicOn: sound.musicOn === true,
        sfxVolume: vol(sound.sfxVolume, DEFAULT_SIMON_SOUND.sfxVolume), musicVolume: vol(sound.musicVolume, DEFAULT_SIMON_SOUND.musicVolume),
      },
    };
  } catch {
    return DEFAULT_PREFS;
  }
};
const writePrefs = (p: Prefs) => {
  try { localStorage.setItem(SIMON_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

/** Personal best for one difficulty and mode — different conditions are never compared. */
function useBest(difficulty: number, mode: SimonMode) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  /** A game was started before the record arrived — it is filled in once it loads. */
  const awaitingRecord = useRef(false);
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api.games.myStatistics("simon-says", "all", difficulty, undefined, mode)
      .then((s) => {
        if (cancelled) return;
        setBest((b) => Math.max(b ?? 0, s.bestScore));
        if (awaitingRecord.current) {
          awaitingRecord.current = false;
          setBestBeforeGame(s.bestScore);
        }
      })
      .catch(() => { if (!cancelled) setBest((b) => b ?? 0); });
    return () => { cancelled = true; };
  }, [difficulty, mode]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => {
    awaitingRecord.current = best === null;
    setBestBeforeGame(best ?? 0);
  }, [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

const fmt = (n: number) => n.toLocaleString("uk-UA");

export const SimonSaysPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readSimonPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  /** Before a game: the main menu, then the Ready screen with the chosen settings. */
  const [screen, setScreen] = useState<"menu" | "ready">("menu");
  const best = useBest(prefs.difficulty, prefs.mode);

  // --- sound ---
  const audio = useMemo(() => new SimonAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);

  const { onSaved: onBestSaved } = best;
  const onSaved = useCallback((saved: SavedGameResult) => {
    onBestSaved(saved);
    if (saved.progression?.leveledUp) setTimeout(() => audio.play("levelUp"), 2200);
  }, [onBestSaved, audio]);

  const { game, status, save, start, reset, togglePause, press, quit, retrySave } = useSimonSays(onSaved);
  // The background music runs only while the game does; a pause also cuts the sounding tone.
  useEffect(() => audio.setPlaying(status === "running"), [audio, status]);

  /**
   * Plays the engine's one-shot effects. They are produced in the same tick that changes the
   * picture (a flash effect comes with the button lighting up), so sound and light stay in step.
   */
  useEffect(() => {
    if (!game) return;
    const pending = game.drainFx();
    if (pending.length === 0) return;
    let flash: Extract<SimonFx, { type: "flash" }> | null = null;
    for (const fx of pending) {
      switch (fx.type) {
        case "start": audio.play("start"); break;
        // After a long frame several flashes may arrive at once — only the current one sounds.
        case "flash": flash = fx; break;
        case "press": if (fx.correct) audio.buttonTone(fx.button, SIMON_TIMING.pressGlowMs, false); break;
        case "roundComplete": audio.play("roundComplete"); break;
        case "combo": audio.play("combo"); break;
        case "milestone": audio.play("milestone"); break;
        case "wrong": audio.play("wrong"); break;
        case "gameOver": audio.play(fx.reason === "timeUp" ? "timeUp" : "gameOver"); break;
      }
    }
    if (flash) audio.buttonTone(flash.button, flash.durationMs, true);
  });

  const startGame = useCallback(async () => {
    audio.unlock();
    best.snapshot();
    try {
      await start({ difficulty: prefs.difficulty, mode: prefs.mode });
      setScreen("menu");
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, prefs.difficulty, prefs.mode, start]);
  const onStartNow = useCallback(() => void startGame(), [startGame]);
  const onPlay = useCallback(() => { audio.unlock(); setScreen("ready"); }, [audio]);
  /** Enter: menu → Ready → game; after a game — play again. */
  const onEnter = useCallback(() => {
    if (status === "idle" && screen === "menu") onPlay();
    else onStartNow();
  }, [status, screen, onPlay, onStartNow]);
  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);
  const onPress = useCallback((button: number) => { audio.unlock(); press(button); }, [audio, press]);
  const toMenu = useCallback(() => { reset(); setScreen("menu"); }, [reset]);

  const buttons = game && status !== "idle" ? game.buttons : simonDifficulty(prefs.difficulty).buttons;
  const onGameKey = useCallback((e: KeyboardEvent) => {
    const button = simonButtonForKey(e.code, buttons);
    if (button === null) return false;
    // A held key repeats — only the first keydown is a press.
    if (!e.repeat) onPress(button);
    return true;
  }, [buttons, onPress]);
  useGameKeyboard({ status, onStart: onEnter, onTogglePause, onGameKey });

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName)) return;
      const ready = status === "idle" && screen === "ready";
      if ((e.code === "Space" && (ready || status === "over")) || (e.code === "KeyR" && status === "over")) {
        e.preventDefault();
        onStartNow();
      }
    };
    window.addEventListener("keydown", onDown);
    return () => window.removeEventListener("keydown", onDown);
  }, [status, screen, onStartNow]);

  // --- view ---
  const active = status !== "idle" ? game : null;
  const stats = active?.stats();
  const score = stats?.score ?? 0;
  const difficulty = active?.settings.difficulty ?? prefs.difficulty;
  const mode = active?.settings.mode ?? prefs.mode;
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const locked = isPlaying(status) || status === "starting";

  const recordPlayed = useRef(false);
  useEffect(() => {
    if (status !== "over") { recordPlayed.current = false; return; }
    if (isNewRecord && !recordPlayed.current) {
      recordPlayed.current = true;
      const id = setTimeout(() => audio.play("newRecord"), 1500); // after the game-over jingle
      return () => clearTimeout(id);
    }
  }, [status, isNewRecord, audio]);

  const setupOf = (compact: boolean) => (
    <SimonSetup
      difficulty={prefs.difficulty} mode={prefs.mode} locked={locked} compact={compact}
      onDifficulty={(d) => updatePrefs({ difficulty: d })} onMode={(m) => updatePrefs({ mode: m })}
    />
  );
  const setup = setupOf(false);
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;

  const overlay =
    status === "idle" || status === "starting" ? (
      screen === "ready" || status === "starting"
        ? <ReadyScreen difficulty={prefs.difficulty} mode={prefs.mode} starting={status === "starting"} onStart={onStartNow} onBack={() => setScreen("menu")} />
        : <MainMenu setup={setup} sound={soundPanel} best={best.best} onPlay={onPlay} />
    ) : status === "paused" ? (
      <PauseMenu sound={soundPanel} onResume={onTogglePause} onRestart={onStartNow} onMenu={toMenu} onEnd={quit} />
    ) : status === "over" && stats ? (
      <GameOverScreen
        stats={stats} best={best.bestBeforeGame} isNewRecord={isNewRecord} save={save} onRetrySave={retrySave}
        onPlayAgain={onStartNow} onMenu={toMenu} onGames={() => navigate("/games")}
      />
    ) : null;

  const banner =
    status !== "running" || !active ? null
      : active.phase === "roundComplete" && active.lastRound ? <RoundCompleteBanner summary={active.lastRound} />
        : active.phase === "wrong" && active.lastMistake
          ? <WrongBanner timeout={active.lastMistake.reason === "timeout"} livesLeft={active.modeConfig.lives !== null ? active.livesLeft : null} />
          : null;

  return (
    <div className="games-page ss-page">
      <GamePageHeader title="Simon Says" status={status} />

      <div className="game-layout dh-layout ss-layout">
        <div className="game-center dh-center ss-center">
          <SimonHud
            game={active} best={best.best} difficulty={difficulty} mode={mode} status={status}
            sound={prefs.sound} onTogglePause={onTogglePause} onSound={setSound}
          />
          <SimonBoard game={active} buttons={buttons} active={status === "running"} onPress={onPress} overlay={overlay} banner={banner}>
            <SimonStatusBar game={active} status={status} />
          </SimonBoard>
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{fmt(score)}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : fmt(Math.max(best.best, score))}</b></div>
            <div className="game-stat"><span>Round</span><b>{active?.round ?? 1}</b></div>
            <div className="game-stat"><span>Sequence</span><b>{active?.length ?? 1}</b></div>
            <div className="game-stat"><span>Difficulty</span><b>{simonDifficulty(difficulty).name}</b></div>
            <div className="game-stat"><span>Mode</span><b>{SIMON_MODES[mode].title}</b></div>
            <div className="game-stat"><span>Combo</span><b>×{stats?.comboMultiplier ?? 1} <small>(max {stats?.maxCombo ?? 0})</small></b></div>
            <div className="game-stat"><span>Avg Reaction</span><b>{formatReaction(stats?.avgReactionMs ?? 0)}</b></div>
            <div className="game-stat"><span>Fastest</span><b>{formatReaction(stats?.fastestReactionMs ?? 0)}</b></div>
            <div className="game-stat"><span>Mistakes</span><b>{stats?.mistakes ?? 0}</b></div>
            <div className="game-stat"><span>Game Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStartNow} onTogglePause={onTogglePause} />
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Налаштування" className="game-panel">{setupOf(true)}</Card>
          <Card size="small" title="Як грати" className="game-panel game-help">
            <ul>
              <li><b>Watch</b> — дивіться й слухайте; кнопки заблоковано</li>
              <li><b>Repeat</b> — повторіть послідовність у тому ж порядку</li>
              <li>Кнопки: <kbd>1</kbd>–<kbd>{buttons}</kbd></li>
              <li>або {buttons === 6 ? <><kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd> / <kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></> : <><kbd>Q</kbd><kbd>W</kbd> / <kbd>A</kbd><kbd>S</kbd></>}</li>
              <li><kbd>P</kbd><kbd>Esc</kbd> — пауза · <kbd>Enter</kbd> — старт</li>
              <li>Раунд: 100 очок + 10 за кожен елемент, × комбо × складність</li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
};
