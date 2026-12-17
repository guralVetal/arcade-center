import { memo, useRef, type CSSProperties, type ReactNode } from "react";
import { CellState, type MinesweeperAction, type MinesweeperGame } from "@pkg/shared";

export type InputMode = "open" | "flag";

interface MinesweeperBoardProps {
  game: MinesweeperGame | null;
  rows: number;
  cols: number;
  /** Interaction allowed (running). */
  active: boolean;
  /** Hide the cells (paused) so the board can't be studied with the clock stopped. */
  concealed: boolean;
  inputMode: InputMode;
  zoom: number;
  onAction: (action: MinesweeperAction, cell: number) => void;
  overlay?: ReactNode;
}

const LONG_PRESS_MS = 420;

type CellView =
  | "hidden" | "flag" | "question" | "open" | "mine" | "exploded" | "wrong-flag" | "found-flag";

const viewOf = (g: MinesweeperGame | null, i: number): CellView => {
  if (!g) return "hidden";
  const st = g.state[i];
  const mine = g.isMine(i);
  if (g.over) {
    if (i === g.exploded) return "exploded";
    if (st === CellState.Flagged) return mine ? "found-flag" : "wrong-flag";
    if (mine) return g.won ? "found-flag" : "mine";
  }
  if (st === CellState.Revealed) return "open";
  if (st === CellState.Flagged) return "flag";
  if (st === CellState.Questioned) return "question";
  return "hidden";
};

const GLYPH: Partial<Record<CellView, string>> = {
  flag: "🚩", question: "?", mine: "💣", exploded: "💥", "wrong-flag": "🚩", "found-flag": "🚩",
};

const Cell = memo(function Cell({
  view, number, fresh, delay,
}: { view: CellView; number: number; fresh: boolean; delay: number }) {
  return (
    <div
      className={`ms-cell ms-cell--${view}${fresh ? " ms-cell--fresh" : ""}`}
      data-n={view === "open" && number > 0 ? number : undefined}
      style={fresh ? ({ animationDelay: `${delay}ms` } as CSSProperties) : undefined}
    >
      {view === "open" ? (number > 0 ? number : "") : GLYPH[view] ?? ""}
    </div>
  );
});

/**
 * Pure view of the engine. One delegated pointer handler for the whole grid:
 * left click / tap → reveal (or flag in Flag mode); right click or long press → flag;
 * click / double-click on an open number → chord.
 */
export const MinesweeperBoard = ({
  game, rows, cols, active, concealed, inputMode, zoom, onAction, overlay,
}: MinesweeperBoardProps) => {
  const press = useRef<{ cell: number; timer: number; fired: boolean; pointerType: string } | null>(null);
  const fresh = new Map((game?.lastReveal?.cells ?? []).map((c, order) => [c, order]));

  const cellAt = (target: EventTarget | null): number | null => {
    const el = (target as HTMLElement | null)?.closest<HTMLElement>("[data-cell]");
    return el ? Number(el.dataset.cell) : null;
  };
  const clearPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };

  const style = {
    ["--cols" as string]: cols,
    ["--rows" as string]: rows,
    ["--zoom" as string]: zoom,
  } as CSSProperties;

  return (
    // The stage has a minimum size so start/result screens fit even on the 9×9 board, and the
    // overlay stays put while a wide board scrolls inside its wrapper.
    <div className="ms-stage">
    <div className="ms-board-wrap">
      <div
        className={`ms-board${concealed ? " ms-board--concealed" : ""}${game?.over ? (game.won ? " ms-board--won" : " ms-board--lost") : ""}`}
        style={style}
        role="grid"
        aria-label={`Поле Сапера ${rows}×${cols}`}
        onContextMenu={(e) => {
          e.preventDefault();
          // Touch long-press is handled by the timer; this is the mouse right click.
          if (!active || press.current?.pointerType === "touch") return;
          const cell = cellAt(e.target);
          if (cell !== null) onAction("flag", cell);
        }}
        onPointerDown={(e) => {
          if (!active || e.button !== 0) return;
          const cell = cellAt(e.target);
          if (cell === null) return;
          clearPress();
          const state = { cell, fired: false, pointerType: e.pointerType, timer: 0 };
          if (e.pointerType !== "mouse") {
            state.timer = window.setTimeout(() => {
              state.fired = true;
              onAction("flag", cell);
              navigator.vibrate?.(15);
            }, LONG_PRESS_MS);
          }
          press.current = state;
        }}
        onPointerUp={(e) => {
          const p = press.current;
          clearPress();
          if (!active || !p || p.fired || e.button !== 0) return;
          const cell = cellAt(e.target);
          if (cell !== p.cell) return;
          onAction(inputMode === "flag" && game?.state[cell] !== CellState.Revealed ? "flag" : "reveal", cell);
        }}
        onPointerLeave={clearPress}
        onPointerCancel={clearPress}
        onDoubleClick={(e) => {
          const cell = cellAt(e.target);
          if (active && cell !== null && game?.state[cell] === CellState.Revealed) onAction("chord", cell);
        }}
      >
        {Array.from({ length: rows * cols }, (_, i) => (
          <div key={i} data-cell={i} role="gridcell" className="ms-slot">
            <Cell
              view={viewOf(game, i)}
              number={game?.adjacent[i] ?? 0}
              fresh={fresh.has(i)}
              delay={Math.min((fresh.get(i) ?? 0) * 6, 350)}
            />
          </div>
        ))}
      </div>
    </div>
    {overlay && <div className="game-overlay ms-overlay">{overlay}</div>}
    </div>
  );
};
