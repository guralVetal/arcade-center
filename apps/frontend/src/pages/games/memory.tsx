import { useCallback, useEffect, useState } from "react";
import { Button, Card, Modal, Segmented, Select, Tag, message } from "antd";
import {
  BulbOutlined,
  CaretRightOutlined,
  PauseOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import {
  MEMORY_CONFIG,
  MEMORY_LEVELS,
  MEMORY_MAX_LEVEL,
  MEMORY_MODES,
  MEMORY_THEMES,
  MEMORY_THEME_CODES,
  MEMORY_WINS_TO_ADVANCE,
  memoryLevel,
  type DifficultyStats,
  type MemoryMode,
  type MemoryThemeCode,
  type SavedGameResult,
} from "@pkg/shared";
import { MemoryBoard } from "../../components/games/memory/MemoryBoard.js";
import { isRankedMemoryMode, useMemory } from "../../components/games/memory/useMemory.js";
import { GamePageHeader, SaveInfo, isPlaying, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { api } from "../../api/endpoints.js";
import { formatDuration, formatTimer } from "../../lib/format-duration.js";

const PLAYABLE_MODES = (Object.keys(MEMORY_MODES) as MemoryMode[]).filter((m) => MEMORY_MODES[m].available);
const SOON_MODES = (Object.keys(MEMORY_MODES) as MemoryMode[]).filter((m) => !MEMORY_MODES[m].available);
const THEME_OPTIONS = MEMORY_THEME_CODES.map((code) => ({
  value: code,
  label: `${MEMORY_THEMES[code].symbols[0][0]} ${MEMORY_THEMES[code].title}`,
}));
const CONFETTI = ["🎉", "⭐", "✨", "🎊", "💫", "🏆"];

interface Prefs {
  difficulty: number;
  theme: MemoryThemeCode;
  mode: MemoryMode;
}

const PREFS_KEY = "games:memory:prefs";
const DEFAULT_PREFS: Prefs = { difficulty: 1, theme: "emojis", mode: "classic" };

/** Last chosen level / theme / mode — a per-browser convenience; results live on the server. */
const readPrefs = (): Prefs => {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>;
    return {
      difficulty: memoryLevel(Number(p.difficulty) || 1).level,
      theme: p.theme && p.theme in MEMORY_THEMES ? p.theme : DEFAULT_PREFS.theme,
      mode: p.mode && PLAYABLE_MODES.includes(p.mode) ? p.mode : DEFAULT_PREFS.mode,
    };
  } catch {
    return DEFAULT_PREFS;
  }
};

/** Per-difficulty records (best score, best time, wins) from the shared statistics endpoint. */
function useLevelRecords() {
  const [byLevel, setByLevel] = useState<Map<number, DifficultyStats> | null>(null);
  const reload = useCallback(async () => {
    try {
      const s = await api.games.myStatistics("memory");
      const map = new Map(s.byDifficulty.map((d) => [d.difficulty, d]));
      setByLevel(map);
      return map;
    } catch {
      setByLevel((m) => m ?? new Map());
      return null;
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { byLevel, reload };
}

/**
 * Levels opened so far: each level opens the next after N wins. Derived from the results stored
 * on the server, so it follows the player across devices. Every level stays selectable — this
 * only drives the recommendation.
 */
const openedLevel = (byLevel: Map<number, DifficultyStats> | null): number => {
  let level = 1;
  while (level < MEMORY_MAX_LEVEL && (byLevel?.get(level)?.extra.wins ?? 0) >= MEMORY_WINS_TO_ADVANCE) level++;
  return level;
};

export const MemoryPage = () => {
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [advanceOffer, setAdvanceOffer] = useState<{ level: number; wins: number } | null>(null);
  /** The level's records before the current game started (to announce new ones). */
  const [before, setBefore] = useState({ score: 0, seconds: 0 });
  const [modal, modalContext] = Modal.useModal();
  const records = useLevelRecords();
  const { reload: reloadRecords } = records;

  const updatePrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  }, []);

  const onSaved = useCallback(async (saved: SavedGameResult) => {
    const map = await reloadRecords();
    const lvl = saved.result.difficulty;
    const wins = map?.get(lvl)?.extra.wins ?? 0;
    // Every N wins on a level → offer the next one. Never mid-game: it only changes the
    // difficulty of the *next* game, and the player may stay.
    if (saved.result.details?.won === true && lvl < MEMORY_MAX_LEVEL && wins > 0 && wins % MEMORY_WINS_TO_ADVANCE === 0) {
      setAdvanceOffer({ level: lvl + 1, wins });
    }
  }, [reloadRecords]);

  const { game, status, save, start, reset, togglePause, flip, hint, giveUp, retrySave } = useMemory(onSaved);

  const startGame = useCallback(async (options: Prefs) => {
    const record = records.byLevel?.get(options.difficulty);
    setBefore({ score: record?.bestScore ?? 0, seconds: record?.extra.bestWinSeconds ?? 0 });
    setAdvanceOffer(null);
    updatePrefs(options);
    try {
      await start(options);
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [records.byLevel, start, updatePrefs]);

  /** Leaving an unfinished game asks first; a started ranked game is then recorded as a loss. */
  const leaveGameThen = useCallback((action: () => void) => {
    if (!(isPlaying(status) && game && game.startedAt !== null && !game.over)) {
      action();
      return;
    }
    const ranked = isRankedMemoryMode(game.settings.mode);
    modal.confirm({
      title: "Завершити поточну партію?",
      content: ranked
        ? "Гра ще не завершена — її буде збережено як незавершену (без перемоги)."
        : "Тренувальна партія не зберігається.",
      okText: "Так, завершити",
      cancelText: "Продовжити гру",
      onOk: () => {
        if (ranked) giveUp();
        action();
      },
    });
  }, [status, game, modal, giveUp]);

  const current: Prefs = game && status !== "idle"
    ? { difficulty: game.settings.difficulty, theme: game.settings.theme, mode: game.settings.mode }
    : prefs;
  const onStart = useCallback(() => void startGame(prefs), [startGame, prefs]);
  const newGame = useCallback(() => leaveGameThen(reset), [leaveGameThen, reset]);
  const restart = useCallback(() => leaveGameThen(() => void startGame(current)), [leaveGameThen, startGame, current]);
  const onGameKey = useCallback((e: KeyboardEvent) => {
    if (e.code === "KeyH") { hint(); return true; }
    return false;
  }, [hint]);
  useGameKeyboard({ status, onStart, onTogglePause: togglePause, onGameKey });

  const preset = memoryLevel(current.difficulty);
  const ranked = isRankedMemoryMode(current.mode);
  const stats = game && status !== "idle" ? game.stats() : null;
  const score = stats?.score ?? 0;
  const record = records.byLevel?.get(preset.level);
  const bestScore = Math.max(record?.bestScore ?? 0, ranked && stats?.won ? score : 0);
  const bestSeconds = record?.extra.bestWinSeconds ?? 0;
  const wonRanked = status === "over" && !!stats?.won && ranked;
  const newScoreRecord = wonRanked && score > before.score;
  const newTimeRecord = wonRanked && (before.seconds === 0 || Math.round(stats!.durationMs / 1000) < before.seconds);
  const hintsLeft = game && status !== "idle" ? game.hintsLeft : ranked ? MEMORY_CONFIG.maxHints : Infinity;
  const hintsLabel = Number.isFinite(hintsLeft) ? String(hintsLeft) : "∞";
  const opened = openedLevel(records.byLevel);

  const setup = (
    <>
      <div className="game-setting">
        <span>Складність</span>
        <Segmented
          block
          className="mem-level-picker"
          value={prefs.difficulty}
          options={MEMORY_LEVELS.map((l) => ({
            value: l.level,
            label: <span title={`${l.name}: ${l.rows}×${l.cols}, ${l.pairs} пар`}>{l.level}{l.level === opened ? " ★" : ""}</span>,
          }))}
          onChange={(v) => updatePrefs({ difficulty: Number(v) })}
        />
        <small className="game-muted">
          <b>{memoryLevel(prefs.difficulty).name}</b> · {memoryLevel(prefs.difficulty).rows}×{memoryLevel(prefs.difficulty).cols}
          {" "}· {memoryLevel(prefs.difficulty).pairs} пар · ★ рекомендований рівень {opened}
        </small>
      </div>
      <div className="game-setting">
        <span>Тема карток</span>
        <Select
          value={prefs.theme}
          options={THEME_OPTIONS}
          onChange={(v) => updatePrefs({ theme: v })}
          aria-label="Тема карток"
        />
      </div>
      <div className="game-setting">
        <span>Режим</span>
        <Segmented
          block
          value={prefs.mode}
          options={PLAYABLE_MODES.map((m) => ({ value: m, label: MEMORY_MODES[m].title }))}
          onChange={(v) => updatePrefs({ mode: v as MemoryMode })}
        />
        <small className="game-muted">
          {prefs.mode === "practice"
            ? "Тренування: необмежені підказки, результат не зберігається і не потрапляє до рейтингу."
            : `Рейтингова гра: ${MEMORY_CONFIG.maxHints} підказки, результат зберігається.`}
        </small>
      </div>
    </>
  );

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen game-screen--wide mem-setup">
        <h2>🃏 Memory Game</h2>
        {setup}
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={status === "starting"} onClick={onStart}>
          Start
        </Button>
        <p className="game-screen__hint">або натисніть Enter · таймер стартує з першої картки</p>
      </div>
    ) : status === "paused" ? (
      <div className="game-screen">
        <h2>Пауза</h2>
        <p className="game-muted">Картки приховано, таймер зупинено</p>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={togglePause}>Resume</Button>
        <p className="game-screen__hint">P або Esc — продовжити</p>
      </div>
    ) : status === "over" && stats ? (
      <div className="game-screen game-screen--wide mem-result">
        {stats.won && (
          <div className="mem-confetti" aria-hidden>
            {Array.from({ length: 14 }, (_, i) => (
              <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.12}s` }}>{CONFETTI[i % CONFETTI.length]}</span>
            ))}
          </div>
        )}
        {stats.won
          ? (newScoreRecord || newTimeRecord
            ? (
              <div className="game-record">
                <TrophyOutlined /> You Win! {newScoreRecord ? "Новий рекорд!" : "Новий рекорд часу!"}
              </div>
            )
            : <h2 className="mem-win-title">🎉 You Win!</h2>)
          : <h2>Партію завершено</h2>}
        {!stats.won && <p className="game-muted">Знайдено {stats.matches} з {stats.pairs} пар</p>}
        {!ranked && <Tag color="blue">Practice — без рейтингу</Tag>}
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <dl className="snake-summary">
          <div><dt>Час</dt><dd>{formatTimer(stats.durationMs)}</dd></div>
          <div><dt>Рівень</dt><dd>{stats.level} · {preset.name}</dd></div>
          <div><dt>Ходів</dt><dd>{stats.moves}</dd></div>
          <div><dt>Невдалих спроб</dt><dd>{stats.misses}</dd></div>
          <div><dt>Макс. Combo</dt><dd>×{stats.maxCombo}</dd></div>
          <div><dt>Підказок</dt><dd>{stats.hintsUsed}</dd></div>
          <div><dt>Combo-бонус</dt><dd>+{stats.scoreBreakdown.comboPoints}</dd></div>
          {stats.won && <div><dt>За швидкість</dt><dd>+{stats.scoreBreakdown.speedBonus}</dd></div>}
          {stats.won && (
            <div><dt>За точність</dt><dd>+{stats.scoreBreakdown.accuracyBonus + stats.scoreBreakdown.perfectBonus}</dd></div>
          )}
          {stats.scoreBreakdown.hintPenalty > 0 && <div><dt>За підказки</dt><dd>−{stats.scoreBreakdown.hintPenalty}</dd></div>}
        </dl>
        {ranked && <SaveInfo save={save} onRetry={retrySave} />}
        {advanceOffer !== null && (
          <div className="ms-advance">
            <span>
              {advanceOffer.wins === MEMORY_WINS_TO_ADVANCE
                ? `Рівень ${advanceOffer.level} відкрито! Перейти на нього?`
                : `Уже ${advanceOffer.wins} перемог на цьому рівні — спробуєте рівень ${advanceOffer.level}?`}
            </span>
            <Button size="small" type="primary" onClick={() => void startGame({ ...current, difficulty: advanceOffer.level })}>Так</Button>
            <Button size="small" onClick={() => setAdvanceOffer(null)}>Залишитись</Button>
          </div>
        )}
        <div className="ms-result__buttons">
          <Button type="primary" icon={<ReloadOutlined />} onClick={() => void startGame(current)}>Зіграти ще раз</Button>
          {stats.won && stats.level < MEMORY_MAX_LEVEL && advanceOffer === null && (
            <Button icon={<PlusOutlined />} onClick={() => void startGame({ ...current, difficulty: stats.level + 1 })}>
              Наступний рівень
            </Button>
          )}
        </div>
        <p className="game-screen__hint">Enter — нова партія</p>
      </div>
    ) : null;

  return (
    <div className="games-page mem-page">
      {modalContext}
      <GamePageHeader title="Memory Game" status={status} />

      <div className="game-layout">
        <div className="game-center">
          <div className="game-mobile-stats mem-mobile-stats">
            <div><span>Очки</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div><span>Час</span><b>{formatTimer(stats?.durationMs ?? 0)}</b></div>
            <div><span>Ходи</span><b>{stats?.moves ?? 0}</b></div>
            <div><span>Пари</span><b>{stats?.matches ?? 0}/{preset.pairs}</b></div>
            <div><span>Combo</span><b>×{stats?.combo ?? 0}</b></div>
          </div>
          <MemoryBoard
            game={status === "idle" ? null : game}
            rows={preset.rows}
            cols={preset.cols}
            active={status === "running"}
            concealed={status === "paused"}
            onFlip={flip}
            overlay={overlay}
          />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{records.byLevel === null ? "…" : bestScore.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Time</span><b>{formatTimer(stats?.durationMs ?? 0)}</b></div>
            <div className="game-stat"><span>Best Time</span><b>{bestSeconds > 0 ? formatTimer(bestSeconds * 1000) : "—"}</b></div>
            <div className="game-stat"><span>Level</span><b>{preset.level} · {preset.name}</b></div>
            <div className="game-stat"><span>Mode</span><b>{MEMORY_MODES[current.mode].title}</b></div>
            <div className="game-stat"><span>Moves</span><b>{stats?.moves ?? 0}</b></div>
            <div className="game-stat"><span>Matches</span><b>{stats?.matches ?? 0} / {preset.pairs}</b></div>
            <div className="game-stat"><span>Remaining</span><b>{preset.pairs - (stats?.matches ?? 0)}</b></div>
            <div className="game-stat"><span>Misses</span><b>{stats?.misses ?? 0}</b></div>
            <div className="game-stat">
              <span>Combo</span>
              <b className={stats && stats.combo >= 2 ? "mem-combo-stat" : ""}>×{stats?.combo ?? 0} <small>(max ×{stats?.maxCombo ?? 0})</small></b>
            </div>
            <div className="game-stat"><span>Hints</span><b>{hintsLabel}</b></div>
          </Card>
          <div className="game-buttons ms-buttons">
            <Button type="primary" icon={<PlusOutlined />} loading={status === "starting"} onClick={newGame}>New Game</Button>
            <Button icon={<ReloadOutlined />} disabled={status === "idle" || status === "starting"} onClick={restart}>Restart</Button>
            <Button
              icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />}
              disabled={!isPlaying(status)}
              onClick={togglePause}
            >
              {status === "paused" ? "Resume" : "Pause"}
            </Button>
            <Button icon={<BulbOutlined />} disabled={status !== "running" || !game?.canHint} onClick={hint}>
              Hint ({hintsLabel})
            </Button>
            <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>Settings</Button>
          </div>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Як грати" className="game-panel game-help">
            <ul>
              <li>Відкривайте по дві картки — однакові залишаються відкритими</li>
              <li>Пари поспіль дають Combo-бонус; помилка скидає серію</li>
              <li>Hint на {MEMORY_CONFIG.hintDurationMs / 1000} с показує всі картки, але зменшує бонуси</li>
              <li><kbd>H</kbd> підказка · <kbd>P</kbd>/<kbd>Esc</kbd> пауза · <kbd>Enter</kbd> старт</li>
            </ul>
          </Card>
        </aside>
      </div>

      <Modal
        title="Налаштування"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        footer={<Button type="primary" onClick={() => setSettingsOpen(false)}>Готово</Button>}
      >
        <div className="mem-settings">
          {setup}
          <small className="game-muted">
            Зміни діють з наступної партії й не впливають на поточну. Тема не впливає на очки та рейтинг.
            <br />Згодом: {SOON_MODES.map((m) => MEMORY_MODES[m].title).join(", ")}.
          </small>
        </div>
      </Modal>
    </div>
  );
};
