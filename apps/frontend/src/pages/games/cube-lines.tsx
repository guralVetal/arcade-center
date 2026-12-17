import { useCallback, useState } from "react";
import { Button, Card, message } from "antd";
import { CaretRightOutlined, ReloadOutlined, TrophyOutlined } from "@ant-design/icons";
import { MAX_LEVEL, MIN_LEVEL, gravityIntervalMs, type CubeLinesAction } from "@pkg/shared";
import { CubeLinesBoard } from "../../components/games/cube-lines/CubeLinesBoard.js";
import { NextPiece } from "../../components/games/cube-lines/NextPiece.js";
import { TouchControls } from "../../components/games/cube-lines/TouchControls.js";
import { useCubeLines } from "../../components/games/cube-lines/useCubeLines.js";
import {
  GameControlButtons,
  GamePageHeader,
  LevelSettingsCard,
  SaveInfo,
  isPlaying,
  useBestScore,
  useGameKeyboard,
} from "../../components/games/common/GameUi.js";

const KEY_ACTIONS: Record<string, CubeLinesAction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowDown: "soft",
  ArrowUp: "cw",
  KeyX: "cw",
  KeyZ: "ccw",
  Space: "hard",
};

const LEVELS = Array.from({ length: MAX_LEVEL - MIN_LEVEL + 1 }, (_, i) => MIN_LEVEL + i);

export const CubeLinesPage = () => {
  const [startLevel, setStartLevel] = useState(1);
  const [autoLevel, setAutoLevel] = useState(true);
  const best = useBestScore("cube-lines");
  const { game, status, save, start, togglePause, act, retrySave } = useCubeLines(best.onSaved);

  const startGame = useCallback(async () => {
    best.snapshot();
    try {
      await start({ startLevel, autoLevel });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [start, startLevel, autoLevel, best]);
  const onStart = useCallback(() => void startGame(), [startGame]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    const action = KEY_ACTIONS[e.code];
    if (!action) return false;
    if (!(action === "hard" && e.repeat)) act(action);
    return true;
  }, [act]);
  useGameKeyboard({ status, onStart, onTogglePause: togglePause, onGameKey });

  const stats = game?.stats();
  const score = stats?.score ?? 0;
  const shownBest = Math.max(best.best ?? 0, status === "over" || isPlaying(status) ? score : 0);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const level = stats?.level ?? startLevel;

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen">
        <h2>CubeLines</h2>
        <p>Рівень {startLevel} · {gravityIntervalMs(startLevel)} мс</p>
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
    ) : status === "over" ? (
      <div className="game-screen">
        {isNewRecord ? (
          <div className="game-record"><TrophyOutlined /> Новий рекорд!</div>
        ) : (
          <h2>Гру завершено</h2>
        )}
        <div className="game-screen__score">{score.toLocaleString("uk-UA")}</div>
        <p>Ліній: {stats?.lines ?? 0} · Рівень: {level}</p>
        <SaveInfo save={save} onRetry={retrySave} />
        <Button type="primary" size="large" icon={<ReloadOutlined />} onClick={onStart}>Нова гра</Button>
        <p className="game-screen__hint">або натисніть Enter</p>
      </div>
    ) : null;

  return (
    <div className="games-page cube-lines-page">
      <GamePageHeader title="CubeLines" status={status} />

      <div className="game-layout">
        <aside className="game-side game-side--left">
          <LevelSettingsCard
            levels={LEVELS}
            startLevel={startLevel}
            onStartLevel={setStartLevel}
            autoLevel={autoLevel}
            onAutoLevel={setAutoLevel}
            locked={isPlaying(status) || status === "starting"}
            intervalLabel={(l) => `Інтервал падіння: ${gravityIntervalMs(l)} мс`}
            autoHint="+1 рівень кожні 10 ліній (макс. 5)"
          />
          <Card size="small" title="Керування" className="game-panel game-help">
            <ul>
              <li><kbd>←</kbd><kbd>→</kbd> рух</li>
              <li><kbd>↓</kbd> прискорення</li>
              <li><kbd>↑</kbd>/<kbd>X</kbd> оберт ↻</li>
              <li><kbd>Z</kbd> оберт ↺</li>
              <li><kbd>Space</kbd> скинути</li>
              <li><kbd>P</kbd>/<kbd>Esc</kbd> пауза</li>
              <li><kbd>Enter</kbd> нова гра</li>
            </ul>
          </Card>
        </aside>

        <div className="game-center">
          <div className="game-mobile-stats">
            <div><span>Рахунок</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div><span>Рекорд</span><b>{shownBest.toLocaleString("uk-UA")}</b></div>
            <div><span>Рівень</span><b>{level}</b></div>
            <div><span>Лінії</span><b>{stats?.lines ?? 0}</b></div>
            <div className="game-mobile-stats__next"><NextPiece type={game?.queue[0]} /></div>
          </div>
          <CubeLinesBoard game={game} overlay={overlay} />
          <TouchControls onAction={act} disabled={status !== "running"} />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" title="Далі" className="game-panel">
            <NextPiece type={game?.queue[0]} />
          </Card>
          <Card size="small" className="game-panel">
            <div className="game-stat"><span>Рахунок</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Рекорд</span><b>{best.best === null ? "…" : shownBest.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Рівень</span><b>{level} / {MAX_LEVEL}</b></div>
            <div className="game-stat"><span>Лінії</span><b>{stats?.lines ?? 0}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={togglePause} />
        </aside>
      </div>
    </div>
  );
};
