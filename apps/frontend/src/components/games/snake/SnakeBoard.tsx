import { useRef, type CSSProperties, type ReactNode } from "react";
import {
  SNAKE_BONUS_LIFETIME_MS,
  SNAKE_COLS,
  SNAKE_ROWS,
  type SnakeDirection,
  type SnakeGame,
} from "@pkg/shared";

interface SnakeBoardProps {
  game: SnakeGame | null;
  /** Unique per game so segments don't animate from the previous game's positions. */
  gameKey: string;
  running: boolean;
  onSwipe: (dir: SnakeDirection) => void;
  overlay?: ReactNode;
}

const SWIPE_MIN_PX = 24;
const pos = (x: number, y: number): CSSProperties => ({
  transform: `translate(calc(${x} * var(--cell)), calc(${y} * var(--cell)))`,
});

/**
 * Pure view of the engine state. Segments are absolutely positioned and CSS-transitioned over
 * one step interval, so movement is smooth while the logic stays on the 30×20 grid. One-shot
 * effects (eat pop, level-up, milestone) are keyed by event id and animate via CSS only.
 */
export const SnakeBoard = ({ game, gameKey, running, onSwipe, overlay }: SnakeBoardProps) => {
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);

  const style = {
    ["--step-ms" as string]: `${game?.intervalMs ?? 180}ms`,
  } as CSSProperties;

  const bonusLeft = game?.bonus ? game.bonusRemainingMs() / SNAKE_BONUS_LIFETIME_MS : 0;
  const recent = (t: number | undefined, ms: number) => !!game && t !== undefined && game.t - t < ms;

  return (
    <div
      className={`snake-board${running ? "" : " snake-board--paused"}${game?.over ? " snake-board--over" : ""}`}
      style={style}
      role="img"
      aria-label={`Ігрове поле ${SNAKE_COLS}×${SNAKE_ROWS}`}
      onPointerDown={(e) => {
        swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      }}
      onPointerUp={(e) => {
        const s = swipe.current;
        swipe.current = null;
        if (!s || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN_PX) return;
        onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
      }}
      onPointerCancel={() => { swipe.current = null; }}
    >
      {game?.food && (
        <div className="snake-food" style={pos(game.food.x, game.food.y)} aria-label="Яблуко">
          <span>🍎</span>
        </div>
      )}
      {game?.bonus && (
        <div
          className="snake-food snake-food--bonus"
          style={{ ...pos(game.bonus.x, game.bonus.y), ["--left" as string]: bonusLeft }}
          aria-label="Бонусний фрукт"
        >
          <span>🌟</span>
          <i className="snake-food__timer" />
        </div>
      )}

      {game?.snake.map((s, i) => (
        <div
          key={`${gameKey}-${i}`}
          className={`snake-seg${i === 0 ? ` snake-seg--head snake-seg--${game.direction}` : ""}`}
          style={{ ...pos(s.x, s.y), ["--i" as string]: Math.min(i, 30) }}
        >
          {i === 0 && <><i className="snake-eye" /><i className="snake-eye" /></>}
        </div>
      ))}

      {game?.lastEat && recent(game.lastEat.t, 900) && (
        <div
          key={`eat-${game.lastEat.id}`}
          className={`snake-pop snake-pop--${game.lastEat.kind}`}
          style={pos(game.lastEat.at.x, game.lastEat.at.y)}
        >
          +{game.lastEat.points}
        </div>
      )}
      {game?.lastLevelUp && recent(game.lastLevelUp.t, 1500) && (
        <div key={`lvl-${game.lastLevelUp.id}`} className="snake-banner">Рівень {game.lastLevelUp.level}!</div>
      )}
      {game?.lastMilestone && recent(game.lastMilestone.t, 1500) && (
        <div key={`ms-${game.lastMilestone.id}`} className="snake-banner snake-banner--milestone">
          Довжина {game.lastMilestone.length}! +{game.lastMilestone.points}
        </div>
      )}

      {overlay && <div className="game-overlay">{overlay}</div>}
    </div>
  );
};
