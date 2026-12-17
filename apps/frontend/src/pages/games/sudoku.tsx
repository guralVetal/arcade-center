import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Modal, Segmented, Switch, Tag, message } from "antd";
import {
  AppstoreOutlined,
  CaretRightOutlined,
  CheckOutlined,
  CloudOutlined,
  CloudSyncOutlined,
  FlagOutlined,
  HomeOutlined,
  PauseOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  SoundOutlined,
  TrophyOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  SUDOKU_LEVELS,
  SUDOKU_MODES,
  generateSudokuAsync,
  sudokuLevel,
  sudokuScore,
  sudokuToString,
  type ActiveGameSession,
  type ApiError,
  type DifficultyStats,
  type SavedGameResult,
  type SudokuAction,
  type SudokuCheckMode,
  type SudokuGame,
} from "@pkg/shared";
import { SudokuBoard } from "../../components/games/sudoku/SudokuBoard.js";
import { NumberPad } from "../../components/games/sudoku/NumberPad.js";
import { DailyPanel } from "../../components/games/sudoku/DailyPanel.js";
import { DEFAULT_SUDOKU_SOUND, SudokuAudio, type SoundSettings } from "../../components/games/sudoku/audio.js";
import { readPracticeSave, useSudoku, type AutosaveState, type PracticeSave } from "../../components/games/sudoku/useSudoku.js";
import { SoundSettingsPanel } from "../../components/games/dot-hunter/screens.js";
import { GamePageHeader, SaveInfo, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { api } from "../../api/endpoints.js";
import { formatDuration, formatTimer } from "../../lib/format-duration.js";

type MenuMode = "classic" | "practice";

interface Prefs {
  mode: MenuMode;
  difficulty: number;
  checkMode: SudokuCheckMode;
  autoRemoveNotes: boolean;
  highlightIdentical: boolean;
  sound: SoundSettings;
}

export const SUDOKU_PREFS_KEY = "games:sudoku:prefs";
const DEFAULT_PREFS: Prefs = {
  mode: "classic", difficulty: 2, checkMode: "instant", autoRemoveNotes: true, highlightIdentical: true, sound: DEFAULT_SUDOKU_SOUND,
};

export const readSudokuPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(SUDOKU_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const prefs: Prefs = { ...DEFAULT_PREFS, ...p, sound: { ...DEFAULT_SUDOKU_SOUND, ...p.sound } };
    if (!SUDOKU_LEVELS.some((l) => l.level === prefs.difficulty)) prefs.difficulty = DEFAULT_PREFS.difficulty;
    if (prefs.mode !== "practice") prefs.mode = "classic";
    if (prefs.checkMode !== "onDemand") prefs.checkMode = "instant";
    return prefs;
  } catch {
    return DEFAULT_PREFS;
  }
};
const writePrefs = (p: Prefs) => {
  try { localStorage.setItem(SUDOKU_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

const AUTOSAVE_LABEL: Record<AutosaveState, { icon: React.ReactNode; text: string }> = {
  idle: { icon: <CloudOutlined />, text: "Автозбереження" },
  saving: { icon: <CloudSyncOutlined />, text: "Збереження…" },
  saved: { icon: <CheckOutlined />, text: "Прогрес збережено" },
  error: { icon: <WarningOutlined />, text: "Не вдалося зберегти" },
};

const DIGIT_KEYS: Record<string, number> = Object.fromEntries(
  [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((d) => [[`Digit${d}`, d], [`Numpad${d}`, d]]),
);
const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

const apiMessage = (e: unknown, fallback: string) =>
  (typeof e === "object" && e !== null && "error" in e && (e as ApiError).error?.message) || fallback;
const firstOpenCell = (g: SudokuGame) => {
  const i = g.values.findIndex((v) => v === 0);
  return i >= 0 ? i : 0;
};
const modeTitle = (g: SudokuGame) => SUDOKU_MODES[g.settings.mode].title;

export const SudokuPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readSudokuPrefs);
  const updatePrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => { const next = { ...p, ...patch }; writePrefs(next); return next; });
  }, []);
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedClassic, setSavedClassic] = useState<ActiveGameSession | null>(null);
  const [savedPractice, setSavedPractice] = useState<PracticeSave | null>(() => readPracticeSave());
  const [checkingSaved, setCheckingSaved] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dailyRefresh, setDailyRefresh] = useState(0);
  const [byLevel, setByLevel] = useState<Map<number, DifficultyStats>>(new Map());
  const [modal, modalContext] = Modal.useModal();

  // --- sound ---
  const audio = useMemo(() => new SudokuAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);

  const loadRecords = useCallback(async () => {
    try {
      const s = await api.games.myStatistics("sudoku", "all", undefined, undefined, "classic");
      setByLevel(new Map(s.byDifficulty.map((d) => [d.difficulty, d])));
    } catch { /* records are optional */ }
  }, []);
  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const onSaved = useCallback((saved: SavedGameResult) => {
    void loadRecords();
    setDailyRefresh((n) => n + 1);
    const p = saved.progression;
    if (p?.newRecord) setTimeout(() => audio.play("record"), 900);
    if (p?.leveledUp) setTimeout(() => audio.play("levelUp"), 1600);
  }, [audio, loadRecords]);

  const { game, status, save, startNew, resumeSaved, resumePractice, continueAsPractice, discardPractice, togglePause, resume, reset, perform, retrySave, autosave } = useSudoku(onSaved);

  useEffect(() => audio.setPlaying(status === "running"), [audio, status]);

  // On load: an unfinished Classic game on the server?
  useEffect(() => {
    let cancelled = false;
    api.games.activeSession("sudoku", "classic")
      .then((s) => { if (!cancelled) setSavedClassic(s); })
      .catch(() => { /* no saved game info */ })
      .finally(() => { if (!cancelled) setCheckingSaved(false); });
    return () => { cancelled = true; };
  }, []);

  // Game end: sound + reload of the daily status.
  const endedRef = useRef(false);
  useEffect(() => {
    if (status !== "over" || !game) { endedRef.current = false; return; }
    if (endedRef.current) return;
    endedRef.current = true;
    audio.play(game.won ? "complete" : "lost");
  }, [status, game, audio]);

  const afterStart = useCallback((g: SudokuGame | null) => {
    setNotesMode(false);
    setSelected(g ? firstOpenCell(g) : null);
  }, []);

  const startGame = useCallback(async (mode: "classic" | "practice" | "daily", difficulty = prefs.difficulty) => {
    audio.unlock();
    const opts = { mode, difficulty, checkMode: prefs.checkMode, autoRemoveNotes: prefs.autoRemoveNotes };
    try {
      if (mode === "practice") {
        setGenerating(true);
        // Practice puzzles are generated in the browser, between frames (no UI freeze).
        const p = await generateSudokuAsync({ seed: Math.floor(Math.random() * 2 ** 32), difficulty });
        setSavedPractice(null);
        await startNew({ ...opts, puzzle: sudokuToString(p.puzzle) });
      } else {
        if (mode === "classic") setSavedClassic(null);
        await startNew(opts);
      }
    } catch (e) {
      message.error(apiMessage(e, "Не вдалося розпочати гру. Спробуйте ще раз."));
      if (mode === "daily") setDailyRefresh((n) => n + 1);
    } finally {
      setGenerating(false);
    }
  }, [audio, prefs.checkMode, prefs.autoRemoveNotes, prefs.difficulty, startNew]);

  // Select the first open cell once a game is on the board.
  const gameRef = useRef<SudokuGame | null>(null);
  useEffect(() => {
    if (game && game !== gameRef.current) { gameRef.current = game; afterStart(game); }
  }, [game, afterStart]);

  const continueClassic = useCallback(() => {
    if (!savedClassic) return;
    audio.unlock();
    resumeSaved(savedClassic);
    setSavedClassic(null);
    resume();
  }, [savedClassic, audio, resumeSaved, resume]);

  const continuePractice = useCallback(() => {
    if (!savedPractice) return;
    audio.unlock();
    resumePractice(savedPractice);
    setSavedPractice(null);
    resume();
  }, [savedPractice, audio, resumePractice, resume]);

  const continueDaily = useCallback(async () => {
    audio.unlock();
    try {
      const s = await api.games.activeSession("sudoku", "daily");
      if (!s) { message.info("Розпочатої щоденної партії не знайдено"); setDailyRefresh((n) => n + 1); return; }
      resumeSaved(s);
      resume();
    } catch {
      message.error("Не вдалося завантажити щоденну партію");
    }
  }, [audio, resumeSaved, resume]);

  const discardClassic = useCallback(() => {
    void api.games.abandonSession("sudoku", "classic").catch(() => undefined);
    setSavedClassic(null);
  }, []);

  /** Leaving an unfinished game asks first (a ranked one is kept on the server). */
  const confirmThen = useCallback((action: () => void) => {
    if (game && !game.over && game.events.length > 0 && isPlaying(status)) {
      modal.confirm({
        title: "Залишити поточну партію?",
        content: game.ranked
          ? "Прогрес збережено — до цієї партії можна повернутися з меню, доки ви не почнете нову такого ж режиму."
          : "Тренувальна партія збережена в браузері — її можна продовжити з меню.",
        okText: "Так",
        cancelText: "Ні, грати далі",
        onOk: action,
      });
    } else {
      action();
    }
  }, [game, status, modal]);

  const toMenu = useCallback(() => confirmThen(() => {
    if (game && !game.over) {
      if (game.ranked && game.settings.mode === "classic") void api.games.activeSession("sudoku", "classic").then(setSavedClassic).catch(() => undefined);
      if (!game.ranked) setSavedPractice(readPracticeSave());
    }
    reset();
    setSelected(null);
    setDailyRefresh((n) => n + 1);
  }), [confirmThen, game, reset]);

  // --- inputs ---
  const playing = status === "running" && !!game && !game.over;

  const apply = useCallback((action: SudokuAction, cell?: number, digit?: number) => {
    if (!game) return false;
    const mistakes = game.mistakes;
    const ok = perform(action, cell, digit);
    if (!ok) return false;
    if (game.mistakes > mistakes) audio.play("error");
    else if (action === "value") audio.play(game.settings.checkMode === "instant" && game.values[cell!] === game.solution[cell!] ? "correct" : "place");
    else if (action === "note" || action === "autoNotes") audio.play("note");
    else if (action === "erase") audio.play("erase");
    else if (action === "hint") audio.play("hint");
    else if (action === "undo" || action === "redo") audio.play("undo");
    return true;
  }, [game, perform, audio]);

  const select = useCallback((cell: number) => {
    if (status !== "running") return;
    audio.unlock();
    setSelected(cell);
    audio.play("select");
  }, [audio, status]);

  const onDigit = useCallback((d: number, forceNote = false) => {
    if (!playing || selected === null) return;
    apply(notesMode || forceNote ? "note" : "value", selected, d);
  }, [playing, selected, notesMode, apply]);

  const onErase = useCallback(() => { if (playing && selected !== null) apply("erase", selected); }, [playing, selected, apply]);
  const onUndo = useCallback(() => { if (playing) apply("undo"); }, [playing, apply]);
  const onRedo = useCallback(() => { if (playing) apply("redo"); }, [playing, apply]);
  const onHint = useCallback(() => {
    if (!playing || !game) return;
    const target = game.hintTarget(selected);
    if (target === null) return;
    if (apply("hint", target)) setSelected(target);
  }, [playing, game, selected, apply]);
  const onCheck = useCallback(() => {
    if (!playing || !game) return;
    const before = game.mistakes;
    if (!apply("check")) return;
    const found = game.mistakes - before;
    if (found > 0) message.warning(`Знайдено помилок: ${found}`);
    else if (game.over) return;
    else message.success("Помилок не знайдено");
  }, [playing, game, apply]);
  const onAutoNotes = useCallback(() => {
    if (!playing || !game) return;
    const hasNotes = game.notes.some((n, i) => n !== 0 && game.values[i] === 0);
    if (!hasNotes) { apply("autoNotes"); return; }
    modal.confirm({
      title: "Перерахувати нотатки?",
      content: "Усі поточні нотатки, включно з введеними вручну, буде замінено допустимими кандидатами. Це можна скасувати через Undo.",
      okText: "Перерахувати",
      cancelText: "Скасувати",
      onOk: () => { apply("autoNotes"); },
    });
  }, [playing, game, apply, modal]);
  const onGiveUp = useCallback(() => {
    if (!playing || !game) return;
    modal.confirm({
      title: "Здатися?",
      content: game.ranked ? "Партію буде завершено поразкою і збережено в історії." : "Тренувальну партію буде завершено.",
      okText: "Здатися",
      okButtonProps: { danger: true },
      cancelText: "Грати далі",
      onOk: () => { apply("quit"); },
    });
  }, [playing, game, apply, modal]);
  const toggleNotes = useCallback(() => setNotesMode((n) => !n), []);

  const onStartKey = useCallback(() => {
    // After a game: Enter = same difficulty (a finished Daily continues as Classic).
    if (status === "over" && game) void startGame(game.ranked ? "classic" : "practice", game.config.level);
    else void startGame(prefs.mode);
  }, [status, game, startGame, prefs.mode]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    if (status !== "running") return false;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.code === "KeyZ") { if (e.shiftKey) onRedo(); else onUndo(); return true; }
    if (ctrl && e.code === "KeyY") { onRedo(); return true; }
    if (ctrl || e.altKey) return false;
    const digit = DIGIT_KEYS[e.code];
    if (digit) { onDigit(digit, e.shiftKey); return true; }
    const arrow = ARROWS[e.code];
    if (arrow) {
      const cur = selected ?? 0;
      const r = (Math.floor(cur / 9) + arrow[0] + 9) % 9;
      const c = ((cur % 9) + arrow[1] + 9) % 9;
      select(r * 9 + c);
      return true;
    }
    if (e.code === "Backspace" || e.code === "Delete" || e.code === "Digit0" || e.code === "Numpad0") { onErase(); return true; }
    if (e.code === "KeyN") { toggleNotes(); return true; }
    if (e.code === "KeyH") { onHint(); return true; }
    if (e.code === "KeyC" && game?.settings.checkMode === "onDemand") { onCheck(); return true; }
    return false;
  }, [status, selected, game, onDigit, onErase, onUndo, onRedo, onHint, onCheck, toggleNotes, select]);
  useGameKeyboard({ status, onStart: onStartKey, onTogglePause: togglePause, onGameKey });

  // --- view data ---
  const stats = game?.stats();
  const level = game && status !== "idle" ? game.config : sudokuLevel(prefs.difficulty);
  const elapsed = game?.elapsedMs ?? 0;
  const potential = game && game.ranked
    ? sudokuScore({ difficulty: game.config.level, mode: game.settings.mode, won: true, mistakes: game.mistakes, hintsUsed: game.hintsUsed, durationMs: elapsed }).score
    : 0;
  const shownScore = status === "over" ? stats?.score ?? 0 : potential;
  const mistakeLimit = game?.mistakeLimit ?? null;
  const remaining = game?.remainingByDigit() ?? new Array(10).fill(9);
  const bestSeconds = byLevel.get(level.level)?.extra.bestWinSeconds ?? 0;
  const progression = save.state === "saved" ? save.saved.progression : undefined;

  const levelPicker = (
    <Segmented
      block
      value={prefs.difficulty}
      options={SUDOKU_LEVELS.map((l) => ({ value: l.level, label: l.name }))}
      onChange={(v) => updatePrefs({ difficulty: Number(v) })}
    />
  );
  const checkModePicker = (
    <Segmented
      block
      value={prefs.checkMode}
      options={[{ value: "instant", label: "Instant Check" }, { value: "onDemand", label: "Check on Demand" }]}
      onChange={(v) => updatePrefs({ checkMode: v as SudokuCheckMode })}
    />
  );

  const menu = (
    <div className="game-screen game-screen--wide sdk-screen">
      <h2>Sudoku</h2>
      {savedClassic && (
        <div className="sdk-resume">
          <span>
            Незавершена партія: <b>{sudokuLevel(Number(savedClassic.settings.difficulty)).name}</b>
            {savedClassic.progress && <> · {formatTimer(Number(savedClassic.progress.elapsedMs))} · заповнено {Number(savedClassic.progress.summary.filled ?? 0)}/81</>}
          </span>
          <div className="ms-result__buttons">
            <Button type="primary" icon={<CaretRightOutlined />} onClick={continueClassic}>Продовжити</Button>
            <Button onClick={discardClassic}>Відмовитись</Button>
          </div>
        </div>
      )}
      {!savedClassic && savedPractice && (
        <div className="sdk-resume">
          <span>Незавершене тренування: <b>{sudokuLevel(savedPractice.settings.difficulty).name}</b> · {formatTimer(savedPractice.elapsedMs)}</span>
          <div className="ms-result__buttons">
            <Button type="primary" icon={<CaretRightOutlined />} onClick={continuePractice}>Продовжити</Button>
            <Button onClick={() => { discardPractice(); setSavedPractice(null); }}>Відмовитись</Button>
          </div>
        </div>
      )}
      <Segmented
        value={prefs.mode}
        options={[{ value: "classic", label: "Classic" }, { value: "practice", label: "Practice" }]}
        onChange={(v) => updatePrefs({ mode: v as MenuMode })}
      />
      <div className="sdk-menu-setting">{levelPicker}</div>
      <p className="game-muted sdk-menu-desc">
        {sudokuLevel(prefs.difficulty).description}
        {prefs.mode === "classic"
          ? <> · помилок: {sudokuLevel(prefs.difficulty).mistakeLimit ?? "∞"} · підказок: {sudokuLevel(prefs.difficulty).hints}</>
          : <> · без обмежень, не в рейтингу</>}
      </p>
      <div className="sdk-menu-setting">{checkModePicker}</div>
      <Button
        type="primary" size="large" icon={<CaretRightOutlined />}
        loading={status === "starting" || generating || checkingSaved}
        onClick={() => void startGame(prefs.mode)}
      >
        {generating ? "Генерація…" : "Почати"}
      </Button>
      <p className="game-screen__hint">або натисніть Enter · Daily Sudoku — на панелі праворуч</p>
    </div>
  );

  const pauseScreen = (
    <div className="game-screen">
      <h2>Пауза</h2>
      <p className="game-muted">Таймер зупинено, поле приховано{game?.ranked ? ", прогрес збережено на сервері" : ""}</p>
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={togglePause}>Продовжити</Button>
      <Button icon={<AppstoreOutlined />} onClick={toMenu}>Меню</Button>
      <p className="game-screen__hint">P або Esc — продовжити</p>
    </div>
  );

  const resultButtons = game && (
    <div className="sdk-result__buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={() => void startGame(game.ranked ? "classic" : "practice", game.config.level)}>Same Difficulty</Button>
      <Button icon={<PlusOutlined />} onClick={toMenu}>New Game</Button>
      <Button icon={<SettingOutlined />} onClick={toMenu}>Change Difficulty</Button>
      <Button icon={<HomeOutlined />} onClick={() => navigate("/games")}>Main Menu</Button>
    </div>
  );

  const summary = stats && (
    <dl className="snake-summary">
      <div><dt>Складність</dt><dd>{level.name}</dd></div>
      <div><dt>Час</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
      <div><dt>Помилки</dt><dd>{stats.mistakes}{mistakeLimit !== null ? ` / ${mistakeLimit}` : ""}</dd></div>
      <div><dt>Підказки</dt><dd>{stats.hintsUsed}</dd></div>
      <div><dt>Ходів</dt><dd>{stats.moves}</dd></div>
      <div><dt>Режим</dt><dd>{game ? modeTitle(game) : ""}</dd></div>
    </dl>
  );

  const victory = game && stats && stats.won && (
    <div className="game-screen game-screen--wide sdk-screen" aria-label="Перемога">
      {progression?.newRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>🎉 Головоломку розв'язано!</h2>}
      {game.ranked && <div className="game-screen__score">{stats.score.toLocaleString("uk-UA")}</div>}
      {game.ranked && (
        <p className="game-muted sdk-breakdown">
          {stats.scoreBreakdown.base} × точність {stats.scoreBreakdown.accuracyMultiplier} × підказки {stats.scoreBreakdown.hintMultiplier} × час {stats.scoreBreakdown.timeMultiplier}
        </p>
      )}
      {summary}
      {game.ranked ? <SaveInfo save={save} onRetry={retrySave} /> : <p className="game-muted">Practice — результат не враховується в рейтингу</p>}
      {resultButtons}
    </div>
  );

  const lostScreen = game && stats && !stats.won && (
    <div className="game-screen game-screen--wide sdk-screen" aria-label="Поразка">
      <h2>{stats.mistakeLimitReached ? "Ліміт помилок вичерпано" : "Партію завершено"}</h2>
      {stats.mistakeLimitReached && <p className="game-muted">Рейтингову партію завершено. Можна дорозв'язати це поле в режимі Practice.</p>}
      {summary}
      {game.ranked && <SaveInfo save={save} onRetry={retrySave} />}
      {stats.mistakeLimitReached && game.ranked && (
        <Button type="primary" onClick={() => { const eng = continueAsPractice(game); afterStart(eng); resume(); }}>
          Продовжити як Practice
        </Button>
      )}
      {resultButtons}
    </div>
  );

  const overlay =
    status === "idle" || status === "starting" ? menu
      : status === "paused" ? pauseScreen
        : status === "over" ? (stats?.won ? victory : lostScreen)
          : null;

  const autosaveInfo = AUTOSAVE_LABEL[autosave];
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;

  return (
    <div className="games-page sdk-page">
      {modalContext}
      <GamePageHeader title="Sudoku" status={status} />

      <div className="game-layout sdk-layout">
        <div className="game-center">
          <div className="game-mobile-stats sdk-mobile-stats" aria-label="Стан гри">
            <div><span>{game ? modeTitle(game) : "Рівень"}</span><b>{level.name}</b></div>
            <div><span>Час</span><b>{formatTimer(elapsed)}</b></div>
            <div><span>Помилки</span><b>{game?.mistakes ?? 0}{mistakeLimit !== null ? `/${mistakeLimit}` : ""}</b></div>
            <div><span>Підказки</span><b>{game ? (Number.isFinite(game.hintsLeft) ? game.hintsLeft : "∞") : level.hints}</b></div>
          </div>
          <SudokuBoard
            game={status === "idle" ? null : game}
            selected={status === "running" ? selected : null}
            highlightIdentical={prefs.highlightIdentical}
            concealed={status === "paused"}
            onSelect={select}
            overlay={overlay}
          />
          {game?.fullButWrong && status === "running" && (
            <p className="sdk-warning" role="status">Поле заповнене, але є помилки — натисніть Check, щоб їх знайти.</p>
          )}
          <NumberPad
            remaining={remaining}
            notesMode={notesMode}
            disabled={!playing}
            canUndo={!!game?.canUndo}
            canRedo={!!game?.canRedo}
            hintsLeft={game ? game.hintsLeft : level.hints}
            showCheck={(game?.settings.checkMode ?? prefs.checkMode) === "onDemand"}
            onDigit={(d) => onDigit(d)}
            onErase={onErase}
            onToggleNotes={toggleNotes}
            onUndo={onUndo}
            onRedo={onRedo}
            onHint={onHint}
            onCheck={onCheck}
            onAutoNotes={onAutoNotes}
          />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel" aria-label="Інформаційна панель">
            <div className="game-stat"><span>Difficulty</span><b>{level.name}</b></div>
            <div className="game-stat"><span>Mode</span><b>{game && status !== "idle" ? modeTitle(game) : SUDOKU_MODES[prefs.mode].title}</b></div>
            <div className="game-stat"><span>Score</span><b>{game?.ranked === false ? "—" : shownScore.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Timer</span><b className="sdk-timer">{formatTimer(elapsed)}</b></div>
            <div className="game-stat"><span>Mistakes</span><b className={game && mistakeLimit !== null && game.mistakes >= mistakeLimit - 1 && game.mistakes > 0 ? "sdk-danger" : ""}>{game?.mistakes ?? 0} / {mistakeLimit ?? "∞"}</b></div>
            <div className="game-stat"><span>Hints Remaining</span><b>{game ? (Number.isFinite(game.hintsLeft) ? game.hintsLeft : "∞") : level.hints}</b></div>
            <div className="game-stat"><span>Notes Mode</span><b>{notesMode ? "ON" : "OFF"}</b></div>
            <div className="game-stat"><span>Найкращий час</span><b>{bestSeconds ? formatDuration(bestSeconds) : "—"}</b></div>
            {isPlaying(status) && (
              <Tag icon={autosaveInfo.icon} color={autosave === "error" ? "red" : autosave === "saved" ? "green" : "default"}>
                {game?.ranked ? autosaveInfo.text : `${autosaveInfo.text} (браузер)`}
              </Tag>
            )}
          </Card>
          <div className="game-buttons ms-buttons">
            <Button type="primary" icon={<PlusOutlined />} onClick={toMenu} disabled={status === "starting"}>New Game</Button>
            <Button
              icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />}
              disabled={!isPlaying(status)}
              onClick={togglePause}
            >
              {status === "paused" ? "Resume" : "Pause"}
            </Button>
            <Button icon={<FlagOutlined />} disabled={!playing} onClick={onGiveUp}>Здатися</Button>
            <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>Settings</Button>
          </div>
          <Card size="small" title="Daily Sudoku" className="game-panel sdk-daily-card">
            <DailyPanel
              refreshKey={dailyRefresh}
              busy={status === "starting"}
              onPlay={() => confirmThen(() => void startGame("daily"))}
              onContinue={() => confirmThen(() => void continueDaily())}
            />
          </Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Як грати" className="game-panel game-help">
            <ul>
              <li>Заповніть поле так, щоб у кожному рядку, стовпці та квадраті 3×3 були цифри 1–9 без повторів</li>
              <li>Клік / стрілки — вибір клітинки · <kbd>1</kbd>–<kbd>9</kbd> — цифра · <kbd>Backspace</kbd> — очистити</li>
              <li><kbd>N</kbd> — нотатки (або <kbd>Shift</kbd>+цифра) · <kbd>H</kbd> — підказка</li>
              <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> — undo / redo</li>
              <li><kbd>P</kbd>/<kbd>Esc</kbd> — пауза · прогрес зберігається автоматично</li>
            </ul>
          </Card>
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
        </aside>
      </div>

      <Modal
        title="Налаштування"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        footer={<Button type="primary" onClick={() => setSettingsOpen(false)}>Готово</Button>}
      >
        <div className="game-setting">
          <span>Складність наступної партії</span>
          {levelPicker}
        </div>
        <div className="game-setting">
          <span>Перевірка помилок (наступна партія)</span>
          {checkModePicker}
          <small className="game-muted">Instant — помилки видно одразу; On Demand — лише після натискання Check (кожна знайдена помилка зараховується).</small>
        </div>
        <div className="game-setting game-setting--row">
          <span>Прибирати цифру з нотаток сусідів після введення</span>
          <Switch aria-label="Auto remove notes" checked={prefs.autoRemoveNotes} onChange={(v) => updatePrefs({ autoRemoveNotes: v })} />
        </div>
        <div className="game-setting game-setting--row">
          <span>Highlight Identical Numbers</span>
          <Switch aria-label="Highlight Identical Numbers" checked={prefs.highlightIdentical} onChange={(v) => updatePrefs({ highlightIdentical: v })} />
        </div>
        {soundPanel}
      </Modal>
    </div>
  );
};
