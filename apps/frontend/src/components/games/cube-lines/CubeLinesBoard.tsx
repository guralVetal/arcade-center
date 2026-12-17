import { useEffect, useState, type ReactNode } from "react";
import { BOARD_WIDTH, HIDDEN_ROWS, VISIBLE_ROWS, type Cell, type CubeLinesGame } from "@pkg/shared";
import { PIECE_COLORS } from "./colors.js";

interface CubeLinesBoardProps {
  game: CubeLinesGame | null;
  overlay?: ReactNode;
}

const CLEAR_LABELS: Record<number, string> = { 2: "Подвійна лінія!", 3: "Потрійна лінія!", 4: "CUBE_LINES!" };

/** Renders locked cells as a grid, the active piece/ghost as absolutely positioned minos. */
export const CubeLinesBoard = ({ game, overlay }: CubeLinesBoardProps) => {
  const [flash, setFlash] = useState<{ id: number; rows: number[]; count: number } | null>(null);
  const clear = game?.lastClear ?? null;

  useEffect(() => {
    if (!clear) return;
    setFlash({ id: clear.id, rows: clear.rows, count: clear.count });
    const timer = setTimeout(() => setFlash(null), clear.count > 1 ? 1100 : 450);
    return () => clearTimeout(timer);
  }, [clear]); // the engine creates a new lastClear object per clear

  const fresh = new Set((game?.lastLock?.cells ?? []).map((c) => `${c.x}:${c.y}`));
  const rows: Cell[][] = game
    ? game.board.slice(HIDDEN_ROWS)
    : Array.from({ length: VISIBLE_ROWS }, () => Array<Cell>(BOARD_WIDTH).fill(null));
  const active = game?.active ?? null;

  return (
    <div className="cube-lines-board" role="grid" aria-label="Ігрове поле CubeLines">
      {rows.map((row, y) =>
        row.map((cell, x) => (
          <div
            key={`${x}:${y}`}
            className={`cube-lines-cell${cell ? " cube-lines-cell--filled" : ""}${cell && fresh.has(`${x}:${y + HIDDEN_ROWS}`) ? " cube-lines-cell--fresh" : ""}`}
            style={cell ? { ["--piece" as string]: PIECE_COLORS[cell] } : undefined}
          />
        )),
      )}

      {active && game && (
        <>
          {game.ghostCells().map((c, i) => (
            <div
              key={`g${i}`}
              className="cube-lines-mino cube-lines-mino--ghost"
              style={{ ["--piece" as string]: PIECE_COLORS[active.type], transform: `translate(calc(${c.x} * var(--cell)), calc(${c.y - HIDDEN_ROWS} * var(--cell)))` }}
            />
          ))}
          {game.activeCells().map((c, i) => (
            <div
              key={`p${active.id}-${i}`}
              className="cube-lines-mino"
              style={{ ["--piece" as string]: PIECE_COLORS[active.type], transform: `translate(calc(${c.x} * var(--cell)), calc(${c.y - HIDDEN_ROWS} * var(--cell)))` }}
            />
          ))}
        </>
      )}

      {flash && (
        <>
          {flash.rows.map((y) => (
            <div key={`f${flash.id}-${y}`} className="cube-lines-clear-flash" style={{ top: `calc(${y - HIDDEN_ROWS} * var(--cell))` }} />
          ))}
          {CLEAR_LABELS[flash.count] && (
            <div key={`m${flash.id}`} className={`cube-lines-clear-message cube-lines-clear-message--${flash.count}`}>
              {CLEAR_LABELS[flash.count]}
            </div>
          )}
        </>
      )}

      {overlay && <div className="game-overlay">{overlay}</div>}
    </div>
  );
};
