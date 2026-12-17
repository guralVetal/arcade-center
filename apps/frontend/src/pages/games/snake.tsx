import { useCallback, useState } from "react";
import { Button, Card, Segmented, message } from "antd";
import { CaretRightOutlined, ReloadOutlined, TrophyOutlined } from "@ant-design/icons";
import {
  SNAKE_FOOD_PER_LEVEL,
  SNAKE_MAX_LEVEL,
  SNAKE_MIN_LEVEL,
  snakeIntervalMs,
  type SnakeDirection,
} from "@pkg/shared";
import { SnakeBoard } from "../../components/games/snake/SnakeBoard.js";
import { SnakeControls } from "../../components/games/snake/SnakeControls.js";
import { useSnake } from "../../components/games/snake/useSnake.js";
import {
  GameControlButtons,
  GamePageHeader,
  LevelSettingsCard,
  SaveInfo,
  isPlaying,
  useBestScore,
  useGameKeyboard,
} from "../../components/games/common/GameUi.js";
import { formatClock, formatDuration } from "../../lib/format-duration.js";

const KEY_DIRECTIONS: Record<string, SnakeDirection> = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

const LEVELS = Array.from({ length: SNAKE_MAX_LEVEL - SNAKE_MIN_LEVEL + 1 }, (_, i) => SNAKE_MIN_LEVEL + i);
const DEATH_LABELS = { wall: "Змійка врізалася в стіну", self: "Змійка вкусила себе", full: "Поле заповнене — перемога!" };

export const SnakePage = () => {
  const [startLevel, setStartLevel] = useState(1);
  const [autoLevel, setAutoLevel] = useState(true);
  const best = useBestScore("snake");
  const { game, status, save, start, togglePause, turn, retrySave } = useSnake(best.onSaved);

  const startGame = useCallback(async () => {
    best.snapshot();
    try {
      await start({ startLevel, autoLevel, mode: "classic" });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [start, startLevel, autoLevel, best]);
  const onStart = useCallback(() => void startGame(), [startGame]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    const dir = KEY_DIRECTIONS[e.code];
    if (!dir) return false;
    if (!e.repeat) turn(dir); // held keys must not queue a burst of turns
    return true;
  }, [turn]);
  useGameKeyboard({ status, onStart, onTogglePause: togglePause, onGameKey });

  const stats = game?.stats();
  const score = stats?.score ?? 0;
  const shownBest = Math.max(best.best ?? 0, status === "over" || isPlaying(status) ? score : 0);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const level = stats?.level ?? startLevel;
  const eaten = (stats?.foodEaten ?? 0) + (stats?.bonusEaten ?? 0);
  const locked = isPlaying(status) || status === "starting";

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen">
        <h2>🐍 Snake</h2>
        <p>Оберіть початковий рівень</p>
        <Segmented
          value={startLevel}
          disabled={locked}
          options={LEVELS.map((l) => ({ value: l, label: String(l) }))}
          onChange={(v) => setStartLevel(Number(v))}
        />
        <p className="game-muted">Крок: {snakeIntervalMs(startLevel)} мс{autoLevel ? " · авто-підвищення" : ""}</p>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={status === "starting"} onClick={onStart}>
          Почати
        </Button>
        <p className="game-screen__hint">або натисніть Enter</p>
      </div>
    ) : status === "paused" ? (
      <div className="game-screen">
        <h2>Пауза</h2>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={togglePause}>Продовжити</Button>
        <p className="game-screen__hint">P або Esc — продовжити</p>
      </div>
    ) : status === "over" && stats ? (
      <div className="game-screen game-screen--wide">
        {isNewRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>Game Over</h2>}
        {stats.deathReason && <p className="game-muted">{DEATH_LABELS[stats.deathReason]}</p>}
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <dl className="snake-summary">
          <div><dt>Макс. довжина</dt><dd>{stats.maxLength}</dd></div>
          <div><dt>З'їдено</dt><dd>{stats.foodEaten} 🍎 · {stats.bonusEaten} 🌟</dd></div>
          <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
          <div><dt>Рівень</dt><dd>{startLevel} → {stats.level}</dd></div>
          <div><dt>Бонус за серії</dt><dd>+{stats.comboPoints}</dd></div>
          <div><dt>Бонус за довжину</dt><dd>+{stats.milestonePoints}</dd></div>
        </dl>
        <SaveInfo save={save} onRetry={retrySave} />
        <Button type="primary" size="large" icon={<ReloadOutlined />} onClick={onStart}>Грати ще раз</Button>
        <p className="game-screen__hint">або натисніть Enter</p>
      </div>
    ) : null;

  return (
    <div className="games-page snake-page">
      <GamePageHeader title="Snake" status={status} />

      <div className="game-layout">
        <div className="game-center">
          <div className="game-mobile-stats snake-mobile-stats">
            <div><span>Очки</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div><span>Рекорд</span><b>{shownBest.toLocaleString("uk-UA")}</b></div>
            <div><span>Рівень</span><b key={`lv-${level}`} className="snake-level">{level}</b></div>
            <div><span>Довжина</span><b>{stats?.length ?? 3}</b></div>
            <div><span>Час</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </div>
          <SnakeBoard
            game={game}
            gameKey={String(game?.settings.seed ?? "none")}
            running={status === "running"}
            onSwipe={turn}
            overlay={overlay}
          />
          <SnakeControls onTurn={turn} disabled={status !== "running"} />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Score</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : shownBest.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat">
              <span>Level</span><b key={`lvl-${level}`} className="snake-level">{level} / {SNAKE_MAX_LEVEL}</b>
            </div>
            <div className="game-stat"><span>Length</span><b>{stats?.length ?? 3}</b></div>
            <div className="game-stat"><span>Food Eaten</span><b>{eaten}</b></div>
            <div className="game-stat"><span>Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={togglePause} />
        </aside>

        <aside className="game-side game-side--left">
          <LevelSettingsCard
            levels={LEVELS}
            startLevel={startLevel}
            onStartLevel={setStartLevel}
            autoLevel={autoLevel}
            onAutoLevel={setAutoLevel}
            locked={locked}
            intervalLabel={(l) => `Крок змійки: ${snakeIntervalMs(l)} мс`}
            autoHint={`+1 рівень кожні ${SNAKE_FOOD_PER_LEVEL} яблук (макс. ${SNAKE_MAX_LEVEL})`}
          >
            <p className="game-muted snake-mode">Режим: Classic (зі стінами)</p>
          </LevelSettingsCard>
          <Card size="small" title="Керування та очки" className="game-panel game-help">
            <ul>
              <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> або <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></li>
              <li><kbd>P</kbd>/<kbd>Esc</kbd> пауза · <kbd>Enter</kbd> нова гра</li>
              <li>🍎 яблуко — 10, 🌟 бонус — 30 (зникає через 7 с)</li>
              <li>Серія швидких фруктів — до +25 за фрукт</li>
              <li>Довжина 10/20/30/50… — разовий бонус</li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
};
