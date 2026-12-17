import { useCallback, useEffect, useState } from "react";
import { Button, Card, Modal, Segmented, Switch, Tag, message } from "antd";
import {
  BulbOutlined,
  CaretRightOutlined,
  CheckOutlined,
  CloudOutlined,
  CloudSyncOutlined,
  DownOutlined,
  LeftOutlined,
  PauseOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SettingOutlined,
  TrophyOutlined,
  UndoOutlined,
  UpOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  G2048_LEVELS,
  G2048_MAX_LEVEL,
  G2048_WINS_TO_ADVANCE,
  game2048Level,
  type ActiveGameSession,
  type DifficultyStats,
  type Direction2048,
  type SavedGameResult,
} from "@pkg/shared";
import { Board2048 } from "../../components/games/g2048/Board2048.js";
import { use2048, type AutosaveState } from "../../components/games/g2048/use2048.js";
import { PadButton } from "../../components/games/common/PadButton.js";
import { GamePageHeader, SaveInfo, isPlaying, useBestScore, useGameKeyboard } from "../../components/games/common/GameUi.js";
import { api } from "../../api/endpoints.js";
import { formatClock, formatDuration } from "../../lib/format-duration.js";

const KEY_DIRECTIONS: Record<string, Direction2048> = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

const AUTOSAVE_LABEL: Record<AutosaveState, { icon: React.ReactNode; text: string }> = {
  idle: { icon: <CloudOutlined />, text: "Автозбереження" },
  saving: { icon: <CloudSyncOutlined />, text: "Збереження…" },
  saved: { icon: <CheckOutlined />, text: "Прогрес збережено" },
  error: { icon: <WarningOutlined />, text: "Не вдалося зберегти" },
};

/** Per-level records (wins, best score) from the shared statistics endpoint. */
function useLevelRecords() {
  const [byLevel, setByLevel] = useState<Map<number, DifficultyStats>>(new Map());
  const reload = useCallback(async () => {
    try {
      const s = await api.games.myStatistics("2048");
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

export const Game2048Page = () => {
  const [difficulty, setDifficulty] = useState(3);
  const [continueAfterWin, setContinueAfterWin] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saved, setSaved] = useState<ActiveGameSession | null>(null);
  const [checkingSaved, setCheckingSaved] = useState(true);
  const [winAcknowledged, setWinAcknowledged] = useState(false);
  const [advanceOffer, setAdvanceOffer] = useState<number | null>(null);
  const [modal, modalContext] = Modal.useModal();
  const best = useBestScore("2048");
  const records = useLevelRecords();
  const { onSaved: onBestSaved } = best;
  const { reload: reloadRecords } = records;

  const onSaved = useCallback(async (result: SavedGameResult) => {
    onBestSaved(result);
    const map = await reloadRecords();
    const lvl = result.result.difficulty;
    const wins = map?.get(lvl)?.extra.wins ?? 0;
    // Every 3rd win on a level unlocks / recommends the next one (records are stored server-side).
    if (result.result.details?.won === true && lvl < G2048_MAX_LEVEL && wins > 0 && wins % G2048_WINS_TO_ADVANCE === 0) {
      setAdvanceOffer(lvl + 1);
    }
  }, [onBestSaved, reloadRecords]);

  const { game, status, save, startNew, resumeSaved, togglePause, resume, perform, retrySave, autosave } = use2048(onSaved);

  // On load: is there an unfinished game on the server?
  useEffect(() => {
    let cancelled = false;
    api.games.activeSession("2048")
      .then((s) => { if (!cancelled) setSaved(s); })
      .catch(() => { /* no saved game info — offer a new game */ })
      .finally(() => { if (!cancelled) setCheckingSaved(false); });
    return () => { cancelled = true; };
  }, []);

  const startGame = useCallback(async (level: number) => {
    best.snapshot();
    setSaved(null);
    setWinAcknowledged(false);
    setAdvanceOffer(null);
    setDifficulty(level);
    try {
      await startNew({ difficulty: level, continueAfterWin, mode: "classic" });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [best, startNew, continueAfterWin]);

  const continueSaved = useCallback(() => {
    if (!saved) return;
    best.snapshot();
    const engine = resumeSaved(saved);
    setDifficulty(engine.settings.difficulty);
    setContinueAfterWin(engine.settings.continueAfterWin);
    setWinAcknowledged(engine.won);
    setSaved(null);
    resume();
  }, [saved, best, resumeSaved, resume]);

  const discardSaved = useCallback(() => {
    void api.games.abandonSession("2048").catch(() => undefined);
    setSaved(null);
  }, []);

  /** Starting over an unfinished game asks first. */
  const confirmThen = useCallback((action: () => void) => {
    if (game && !game.over && game.moves > 0 && (isPlaying(status))) {
      modal.confirm({
        title: "Почати нову партію?",
        content: "Поточна гра ще не завершена — її прогрес буде втрачено, а результат не збережеться.",
        okText: "Так, нова гра",
        cancelText: "Продовжити поточну",
        onOk: action,
      });
    } else {
      action();
    }
  }, [game, status, modal]);

  const newGame = useCallback(() => confirmThen(() => void startGame(difficulty)), [confirmThen, startGame, difficulty]);
  // The "You Win" screen waits for Continue / Finish — no moves behind it.
  const showWin = !!game && game.won && !game.over && !winAcknowledged && status === "running";
  const move = useCallback((dir: Direction2048) => { if (!showWin) perform(dir); }, [perform, showWin]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    const dir = KEY_DIRECTIONS[e.code];
    if (dir) { move(dir); return true; }
    if (showWin) return false;
    if (e.code === "KeyU") { perform("undo"); return true; }
    if (e.code === "KeyH") { perform("hint"); return true; }
    return false;
  }, [move, perform, showWin]);
  useGameKeyboard({ status, onStart: newGame, onTogglePause: togglePause, onGameKey });

  const level = game && status !== "idle" ? game.config : game2048Level(difficulty);
  const stats = game?.stats();
  const score = stats?.score ?? 0;
  const shownBest = Math.max(best.best ?? 0, status === "over" || isPlaying(status) ? score : 0);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const moves = stats?.moves ?? 0;
  const avgMoveMs = moves > 0 ? Math.round((game?.elapsedMs ?? 0) / moves) : 0;
  const levelBest = records.byLevel.get(level.level)?.bestScore ?? 0;

  const levelPicker = (
    <Segmented
      value={difficulty}
      options={G2048_LEVELS.map((l) => ({ value: l.level, label: String(l.level) }))}
      onChange={(v) => setDifficulty(Number(v))}
    />
  );

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen game-screen--wide">
        <h2>2048</h2>
        {saved ? (
          <>
            <p>У вас є незавершена партія</p>
            <p className="game-muted">
              {game2048Level(Number(saved.settings.difficulty)).name} · рахунок {Number(saved.progress?.summary.score ?? 0).toLocaleString("uk-UA")}
              {" "}· ходів {Number(saved.progress?.summary.moves ?? 0)} · макс. плитка {Number(saved.progress?.summary.maxTile ?? 0)}
            </p>
            <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={continueSaved}>Продовжити гру</Button>
            <Button onClick={discardSaved}>Почати нову</Button>
          </>
        ) : (
          <>
            <p>Оберіть рівень</p>
            {levelPicker}
            <p className="game-muted">
              <b>{game2048Level(difficulty).name}</b> · поле {game2048Level(difficulty).size}×{game2048Level(difficulty).size} · ціль {game2048Level(difficulty).target}
            </p>
            <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={status === "starting" || checkingSaved} onClick={() => void startGame(difficulty)}>
              Почати
            </Button>
            <p className="game-screen__hint">або натисніть Enter</p>
          </>
        )}
      </div>
    ) : status === "paused" ? (
      <div className="game-screen">
        <h2>Пауза</h2>
        <p className="game-muted">Таймер зупинено, прогрес збережено на сервері</p>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={togglePause}>Продовжити</Button>
        <p className="game-screen__hint">P або Esc — продовжити</p>
      </div>
    ) : showWin ? (
      <div className="game-screen">
        <div className="game-record"><TrophyOutlined /> You Win!</div>
        <p>Плитка {game!.target} зібрана!</p>
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <p className="game-muted">Макс. плитка {game!.maxTile}</p>
        <div className="ms-result__buttons">
          <Button type="primary" onClick={() => setWinAcknowledged(true)}>Продовжити гру</Button>
          <Button onClick={() => perform("finish")}>Завершити партію</Button>
        </div>
      </div>
    ) : status === "over" && stats ? (
      <div className="game-screen game-screen--wide ms-result">
        {stats.won
          ? (isNewRecord ? <div className="game-record"><TrophyOutlined /> You Win! Новий рекорд!</div> : <h2>🎉 You Win!</h2>)
          : (isNewRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>Game Over</h2>)}
        {stats.gameOver && <p className="game-muted">Ходів більше немає</p>}
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <dl className="snake-summary">
          <div><dt>Макс. плитка</dt><dd>{stats.maxTile}</dd></div>
          <div><dt>Ходів</dt><dd>{stats.moves}</dd></div>
          <div><dt>Об'єднань</dt><dd>{stats.merges}</dd></div>
          <div><dt>Час</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
          <div><dt>Підказок / Undo</dt><dd>{stats.hintsUsed} / {stats.undosUsed}</dd></div>
          <div><dt>Рівень</dt><dd>{stats.level} · {level.name}</dd></div>
        </dl>
        <SaveInfo save={save} onRetry={retrySave} />
        {advanceOffer !== null && (
          <div className="ms-advance">
            <span>🔓 Відкрито рівень {advanceOffer} ({game2048Level(advanceOffer).name}) — {G2048_WINS_TO_ADVANCE} перемоги на поточному. Перейти?</span>
            <Button size="small" type="primary" onClick={() => void startGame(advanceOffer)}>Так</Button>
            <Button size="small" onClick={() => setAdvanceOffer(null)}>Залишитись</Button>
          </div>
        )}
        <div className="ms-result__buttons">
          <Button type="primary" icon={<ReloadOutlined />} onClick={() => void startGame(stats.level)}>Нова партія</Button>
        </div>
        <p className="game-screen__hint">Enter — нова партія</p>
      </div>
    ) : null;

  const autosaveInfo = AUTOSAVE_LABEL[autosave];

  return (
    <div className="games-page g2048-page">
      {modalContext}
      <GamePageHeader title="2048" status={status} />

      <div className="game-layout">
        <div className="game-center">
          <div className="game-mobile-stats g2048-mobile-stats">
            <div><span>Очки</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div><span>Рекорд</span><b>{shownBest.toLocaleString("uk-UA")}</b></div>
            <div><span>Плитка</span><b>{stats?.maxTile ?? 0}</b></div>
            <div><span>Час</span><b>{formatClock(game?.elapsedMs ?? 0)}</b></div>
          </div>
          <Board2048
            game={status === "idle" ? null : game}
            size={level.size}
            active={status === "running" && !showWin}
            concealed={status === "paused"}
            onMove={move}
            overlay={overlay}
          />
          <div className="g2048-actions">
            <Button icon={<UndoOutlined />} disabled={status !== "running" || showWin || !game?.canUndo} onClick={() => perform("undo")}>
              Undo{game ? ` (${Math.max(0, 1 - game.undosUsed)})` : ""}
            </Button>
            <Button icon={<BulbOutlined />} disabled={status !== "running" || showWin} onClick={() => perform("hint")}>Hint</Button>
            {isPlaying(status) && (
              <Tag icon={autosaveInfo.icon} color={autosave === "error" ? "red" : autosave === "saved" ? "green" : "default"}>
                {autosaveInfo.text}
              </Tag>
            )}
          </div>
          <div className={`game-pad snake-pad${status !== "running" || showWin ? " game-pad--disabled" : ""}`} aria-label="Кнопки напрямків">
            <PadButton className="snake-pad__up" label="Вгору" icon={<UpOutlined />} onAction={() => move("up")} />
            <PadButton className="snake-pad__left" label="Ліворуч" icon={<LeftOutlined />} onAction={() => move("left")} />
            <PadButton className="snake-pad__down" label="Вниз" icon={<DownOutlined />} onAction={() => move("down")} />
            <PadButton className="snake-pad__right" label="Праворуч" icon={<RightOutlined />} onAction={() => move("right")} />
          </div>
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : shownBest.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Level</span><b>{level.level} · {level.name}</b></div>
            <div className="game-stat"><span>Target</span><b>{level.target}</b></div>
            <div className="game-stat"><span>Max Tile</span><b>{stats?.maxTile ?? 0}</b></div>
            <div className="game-stat"><span>Moves</span><b>{moves}</b></div>
            <div className="game-stat"><span>Merges</span><b>{stats?.merges ?? 0}</b></div>
            <div className="game-stat"><span>Time</span><b>{formatClock(game?.elapsedMs ?? 0)}</b></div>
            <div className="game-stat"><span>Сер. час ходу</span><b>{avgMoveMs ? `${(avgMoveMs / 1000).toFixed(1)} с` : "—"}</b></div>
            <div className="game-stat"><span>Рекорд рівня</span><b>{levelBest.toLocaleString("uk-UA")}</b></div>
          </Card>
          <div className="game-buttons ms-buttons">
            <Button type="primary" icon={<PlusOutlined />} loading={status === "starting"} onClick={newGame}>New Game</Button>
            <Button icon={<ReloadOutlined />} disabled={status === "idle" || status === "starting"} onClick={newGame}>Restart</Button>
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
              <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> / <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — хід, свайп на телефоні</li>
              <li>Однакові плитки зливаються; очки = значення нової плитки</li>
              <li><kbd>U</kbd> — Undo (1 за партію) · <kbd>H</kbd> — підказка</li>
              <li><kbd>P</kbd>/<kbd>Esc</kbd> пауза · <kbd>Enter</kbd> нова гра · прогрес зберігається автоматично</li>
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
          <span>Рівень наступної партії</span>
          <Segmented
            block
            value={difficulty}
            options={G2048_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` }))}
            onChange={(v) => setDifficulty(Number(v))}
          />
          <small className="game-muted">
            {game2048Level(difficulty).size}×{game2048Level(difficulty).size}, ціль {game2048Level(difficulty).target}. Зміна не впливає на поточну гру.
          </small>
        </div>
        <div className="game-setting game-setting--row">
          <span>Продовжувати гру після досягнення цілі</span>
          <Switch checked={continueAfterWin} onChange={setContinueAfterWin} />
        </div>
        <small className="game-muted">Режим: Classic. Daily Challenge, Time Attack, Custom та інші — згодом.</small>
      </Modal>
    </div>
  );
};
