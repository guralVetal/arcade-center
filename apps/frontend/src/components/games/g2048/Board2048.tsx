import { useRef, type CSSProperties, type ReactNode } from "react";
import type { Direction2048, Game2048 } from "@pkg/shared";

interface Board2048Props {
  game: Game2048 | null;
  size: number;
  active: boolean;
  /** Hide tiles while paused. */
  concealed: boolean;
  onMove: (dir: Direction2048) => void;
  overlay?: ReactNode;
}

const SWIPE_MIN_PX = 28;
const HINT_ARROWS: Record<Direction2048, string> = { up: "↑", down: "↓", left: "←", right: "→" };

const tileStyle = (cell: number, size: number, from?: number): CSSProperties => {
  const x = cell % size;
  const y = Math.floor(cell / size);
  const fx = from === undefined ? x : from % size;
  const fy = from === undefined ? y : Math.floor(from / size);
  return { ["--x" as string]: x, ["--y" as string]: y, ["--fx" as string]: fx, ["--fy" as string]: fy };
};

const tileClass = (value: number) => `g2048-tile${value >= 4096 ? " g2048-tile--super" : ""}`;

/**
 * View of the engine. Tiles are absolutely positioned; after each move every tile slides in from
 * the cell it came from (the engine reports transitions), merged tiles pop and the new tile
 * appears. A merge's second source is drawn as a ghost that slides in and fades.
 */
export const Board2048 = ({ game, size, active, concealed, onMove, overlay }: Board2048Props) => {
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const move = game?.lastMove ?? null;
  const transitionTo = new Map((move?.transitions ?? []).map((t) => [t.to, t]));
  const key = (cell: number) => `${move?.id ?? `u${game?.undoSeq ?? 0}`}-${cell}`;

  return (
    <div
      className={`g2048-board${concealed ? " g2048-board--concealed" : ""}`}
      style={{ ["--n" as string]: size }}
      role="grid"
      aria-label={`Поле 2048 ${size}×${size}`}
      onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; }}
      onPointerUp={(e) => {
        const s = swipe.current;
        swipe.current = null;
        if (!active || !s || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN_PX) return;
        onMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
      }}
      onPointerCancel={() => { swipe.current = null; }}
    >
      {Array.from({ length: size * size }, (_, i) => <div key={`bg${i}`} className="g2048-cell" style={tileStyle(i, size)} />)}

      {game && !concealed && (
        <>
          {/* Second sources of merges: slide into the merged cell, then fade. */}
          {(move?.transitions ?? []).filter((t) => t.merged).map((t) => (
            <div
              key={`ghost-${move!.id}-${t.to}`}
              className={`${tileClass(t.value / 2)} g2048-tile--ghost`}
              data-v={t.value / 2}
              style={tileStyle(t.to, size, t.from[1])}
            >
              {t.value / 2}
            </div>
          ))}
          {game.board.map((v, cell) => {
            if (v === 0) return null;
            const t = transitionTo.get(cell);
            const spawned = move?.spawned === cell;
            const cls = `${tileClass(v)}${t?.merged ? " g2048-tile--merged" : ""}${spawned ? " g2048-tile--new" : ""}${t && !spawned ? " g2048-tile--moved" : ""}`;
            return (
              <div key={key(cell)} className={cls} data-v={v} style={tileStyle(cell, size, spawned ? undefined : t?.from[0])}>
                <span style={{ ["--digits" as string]: String(v).length }}>{v}</span>
              </div>
            );
          })}
          {move && move.gained > 0 && <div key={`pts-${move.id}`} className="g2048-points">+{move.gained}</div>}
          {game.hint && !game.over && (
            <div key={`hint-${game.hintsUsed}`} className={`g2048-hint g2048-hint--${game.hint}`} aria-label={`Підказка: ${game.hint}`}>
              {HINT_ARROWS[game.hint]}
            </div>
          )}
        </>
      )}
      {overlay && <div className="game-overlay">{overlay}</div>}
    </div>
  );
};
