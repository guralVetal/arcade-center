import { useCallback, useEffect, useState } from "react";
import { Button, Card, Modal, Segmented, Switch, message } from "antd";
import {
  CaretRightOutlined,
  FlagOutlined,
  PauseOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  TrophyOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from "@ant-design/icons";
import {
  MINESWEEPER_LEVELS,
  MINESWEEPER_MAX_LEVEL,
  MINESWEEPER_WINS_TO_ADVANCE,
  minesweeperLevel,
  type DifficultyStats,
  type SavedGameResult,
} from "@pkg/shared";
import { MinesweeperBoard, type InputMode } from "../../components/games/minesweeper/MinesweeperBoard.js";
import { useMinesweeper } from "../../components/games/minesweeper/useMinesweeper.js";
import { GamePageHeader, SaveInfo, isPlaying, useBestScore, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { api } from "../../api/endpoints.js";
import { formatClock, formatDuration } from "../../lib/format-duration.js";

const LEVEL_OPTIONS = MINESWEEPER_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` }));
const ZOOM_STEPS = [0.7, 0.85, 1, 1.2, 1.4];

/** Per-difficulty records (best time, wins) from the shared statistics endpoint. */
function useLevelRecords() {
  const [byLevel, setByLevel] = useState<Map<number, DifficultyStats>>(new Map());
  const reload = useCallback(async () => {
    try {
      const s = await api.games.myStatistics("minesweeper");
      const map = new Map(s.byDifficulty.map((d) => [d.difficulty, d]));
      setByLevel(map);
      return map;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { byLevel, reload };
}

export const MinesweeperPage = () => {
  const [difficulty, setDifficulty] = useState(1);
  const [questionMarks, setQuestionMarks] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>("open");
  const [zoomIdx, setZoomIdx] = useState(2);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [advanceOffer, setAdvanceOffer] = useState<number | null>(null);
  const [modal, modalContext] = Modal.useModal();
  const best = useBestScore("minesweeper");
  const records = useLevelRecords();
  const { reload: reloadRecords } = records;
  const { onSaved: onBestSaved } = best;

  const onSaved = useCallback(async (saved: SavedGameResult) => {
    onBestSaved(saved);
    const map = await reloadRecords();
    const lvl = saved.result.difficulty;
    const wins = map?.get(lvl)?.extra.wins ?? 0;
    const justWon = saved.result.details?.won === true;
    // Every N wins on a level → suggest (or apply) the next one. Never mid-game: it only
    // changes the difficulty used for the *next* game.
    if (justWon && lvl < MINESWEEPER_MAX_LEVEL && wins > 0 && wins % MINESWEEPER_WINS_TO_ADVANCE === 0) {
      if (autoAdvance) {
        setDifficulty(lvl + 1);
        message.success(`${wins} перемог на рівні ${lvl} — наступна гра на рівні ${lvl + 1}`);
      } else {
        setAdvanceOffer(lvl + 1);
      }
    }
  }, [onBestSaved, reloadRecords, autoAdvance]);

  const { game, status, save, start, togglePause, click, retrySave } = useMinesweeper(onSaved);

  const startGame = useCallback(async (level: number) => {
    best.snapshot();
    setAdvanceOffer(null);
    setDifficulty(level);
    try {
      await start({ difficulty: level, questionMarks, mode: "classic" });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [best, start, questionMarks]);

  /** Starting over during an unfinished game asks first. */
  const confirmThen = useCallback((action: () => void) => {
    if (isPlaying(status) && game && game.startedAt !== null && !game.over) {
      modal.confirm({
        title: "Почати нову партію?",
        content: "Поточна гра ще не завершена і не буде збережена.",
        okText: "Так, нова гра",
        cancelText: "Продовжити поточну",
        onOk: action,
      });
    } else {
      action();
    }
  }, [status, game, modal]);

  const restart = useCallback(() => confirmThen(() => void startGame(difficulty)), [confirmThen, startGame, difficulty]);
  const onStart = useCallback(() => void startGame(difficulty), [startGame, difficulty]);
  const onGameKey = useCallback((e: KeyboardEvent) => {
    if (e.code === "KeyF") { setInputMode((m) => (m === "open" ? "flag" : "open")); return true; }
    return false;
  }, []);
  useGameKeyboard({ status, onStart: restart, onTogglePause: togglePause, onGameKey });

  // The level picker shows the board of the difficulty about to be played.
  const preset = minesweeperLevel(game && status !== "idle" ? game.settings.difficulty : difficulty);
  const stats = game?.stats();
  const score = stats?.score ?? 0;
  const flags = game?.flags ?? 0;
  const bestTime = records.byLevel.get(preset.level)?.extra.bestWinSeconds ?? 0;
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const shownBest = Math.max(best.best ?? 0, status === "over" || isPlaying(status) ? score : 0);

  const levelPicker = (
    <Segmented
      className="ms-level-picker"
      value={difficulty}
      options={LEVEL_OPTIONS.map((o) => ({
        ...o,
        label: <span title={`${minesweeperLevel(o.value).rows}×${minesweeperLevel(o.value).cols}, ${minesweeperLevel(o.value).mines} мін`}>{o.label}</span>,
      }))}
      onChange={(v) => setDifficulty(Number(v))}
    />
  );

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen game-screen--wide">
        <h2>💣 Minesweeper</h2>
        <p>Оберіть складність</p>
        <Segmented
          value={difficulty}
          options={MINESWEEPER_LEVELS.map((l) => ({ value: l.level, label: String(l.level) }))}
          onChange={(v) => setDifficulty(Number(v))}
        />
        <p className="game-muted">
          <b>{preset.name}</b> · {preset.rows}×{preset.cols} · {preset.mines} мін
          <br />Перший клік завжди безпечний
        </p>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={status === "starting"} onClick={onStart}>
          Почати
        </Button>
        <p className="game-screen__hint">або натисніть Enter</p>
      </div>
    ) : status === "paused" ? (
      <div className="game-screen">
        <h2>Пауза</h2>
        <p className="game-muted">Поле приховано, таймер зупинено</p>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={togglePause}>Продовжити</Button>
        <p className="game-screen__hint">P або Esc — продовжити</p>
      </div>
    ) : status === "over" && stats ? (
      <div className="game-screen game-screen--wide ms-result">
        {stats.won
          ? (isNewRecord ? <div className="game-record"><TrophyOutlined /> You Win! Новий рекорд!</div> : <h2>🎉 You Win!</h2>)
          : <h2>💥 Game Over</h2>}
        {!stats.won && <p className="game-muted">Ви відкрили міну</p>}
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <dl className="snake-summary">
          <div><dt>Час</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
          <div><dt>Рівень</dt><dd>{stats.level} · {preset.name}</dd></div>
          <div><dt>Відкрито клітинок</dt><dd>{stats.revealed}</dd></div>
          <div><dt>Прапорців</dt><dd>{stats.flags}{stats.wrongFlags ? ` (${stats.wrongFlags} хибних)` : ""}</dd></div>
          {stats.won && <div><dt>Бонус за швидкість</dt><dd>+{stats.scoreBreakdown.speedBonus}</dd></div>}
          {stats.won && stats.scoreBreakdown.noFlagBonus > 0 && <div><dt>Без прапорців</dt><dd>+{stats.scoreBreakdown.noFlagBonus}</dd></div>}
        </dl>
        <SaveInfo save={save} onRetry={retrySave} />
        {advanceOffer !== null && (
          <div className="ms-advance">
            <span>Ще {MINESWEEPER_WINS_TO_ADVANCE} перемоги на цьому рівні — спробуєте рівень {advanceOffer}?</span>
            <Button size="small" type="primary" onClick={() => void startGame(advanceOffer)}>Так</Button>
            <Button size="small" onClick={() => setAdvanceOffer(null)}>Залишитись</Button>
          </div>
        )}
        <div className="ms-result__buttons">
          <Button type="primary" icon={<ReloadOutlined />} onClick={onStart}>Нова партія</Button>
          {stats.won && stats.level < MINESWEEPER_MAX_LEVEL && advanceOffer === null && (
            <Button icon={<PlusOutlined />} onClick={() => void startGame(stats.level + 1)}>Наступний рівень</Button>
          )}
        </div>
        <p className="game-screen__hint">Enter — нова партія</p>
      </div>
    ) : null;

  return (
    <div className="games-page ms-page">
      {modalContext}
      <GamePageHeader title="Minesweeper" status={status} />

      <div className="game-layout">
        <div className="game-center">
          <div className="game-mobile-stats ms-mobile-stats">
            <div><span>Очки</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div><span>Час</span><b>{formatClock(game?.elapsedMs ?? 0)}</b></div>
            <div><span>Міни</span><b className={preset.mines - flags < 0 ? "ms-negative" : ""}>{preset.mines - flags}</b></div>
            <div><span>Рівень</span><b>{preset.level}</b></div>
          </div>
          <div className="ms-toolbar">
            <Segmented
              value={inputMode}
              onChange={(v) => setInputMode(v as InputMode)}
              options={[
                { value: "open", label: "⛏️ Open" },
                { value: "flag", label: <span><FlagOutlined /> Flag</span> },
              ]}
            />
            <span className="ms-zoom">
              <Button size="small" icon={<ZoomOutOutlined />} aria-label="Зменшити" disabled={zoomIdx === 0} onClick={() => setZoomIdx((z) => z - 1)} />
              <Button size="small" icon={<ZoomInOutlined />} aria-label="Збільшити" disabled={zoomIdx === ZOOM_STEPS.length - 1} onClick={() => setZoomIdx((z) => z + 1)} />
            </span>
          </div>
          <MinesweeperBoard
            game={status === "idle" ? null : game}
            rows={preset.rows}
            cols={preset.cols}
            active={status === "running"}
            concealed={status === "paused"}
            inputMode={inputMode}
            zoom={ZOOM_STEPS[zoomIdx]!}
            onAction={click}
            overlay={overlay}
          />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : shownBest.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Time</span><b>{formatClock(game?.elapsedMs ?? 0)}</b></div>
            <div className="game-stat"><span>Best Time</span><b>{bestTime > 0 ? formatClock(bestTime * 1000) : "—"}</b></div>
            <div className="game-stat"><span>Level</span><b>{preset.level} · {preset.name}</b></div>
            <div className="game-stat"><span>Mines</span><b>{preset.mines}</b></div>
            <div className="game-stat"><span>Flags</span><b>{flags}</b></div>
            <div className="game-stat">
              <span>Remaining</span><b className={preset.mines - flags < 0 ? "ms-negative" : ""}>{preset.mines - flags}</b>
            </div>
          </Card>
          <div className="game-buttons ms-buttons">
            <Button type="primary" icon={<PlusOutlined />} loading={status === "starting"} onClick={restart}>New Game</Button>
            <Button icon={<ReloadOutlined />} disabled={status === "idle" || status === "starting"} onClick={restart}>Restart</Button>
            <Button
              icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />}
              disabled={!isPlaying(status)}
              onClick={togglePause}
            >
              {status === "paused" ? "Resume" : "Pause"}
            </Button>
            <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>Settings</Button>
          </div>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Як грати" className="game-panel game-help">
            <ul>
              <li>Клік — відкрити, правий клік — 🚩 / ?</li>
              <li>Клік або подвійний клік по числу — відкрити сусідів (chording)</li>
              <li>Телефон: режим Flag або довге натискання — прапорець</li>
              <li><kbd>F</kbd> режим · <kbd>P</kbd>/<kbd>Esc</kbd> пауза · <kbd>Enter</kbd> нова гра</li>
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
        <div className="game-setting">
          <span>Складність наступної партії</span>
          {levelPicker}
          <small className="game-muted">Зміна не впливає на поточну незавершену гру.</small>
        </div>
        <div className="game-setting game-setting--row">
          <span>Знак питання (🚩 → ? → порожньо)</span>
          <Switch checked={questionMarks} onChange={setQuestionMarks} />
        </div>
        <div className="game-setting game-setting--row">
          <span>Авто-перехід на наступний рівень після {MINESWEEPER_WINS_TO_ADVANCE} перемог</span>
          <Switch checked={autoAdvance} onChange={setAutoAdvance} />
        </div>
        <small className="game-muted">Режим: Classic. Інші режими (Time Attack, No Flags, Daily, Custom) — згодом.</small>
      </Modal>
    </div>
  );
};
