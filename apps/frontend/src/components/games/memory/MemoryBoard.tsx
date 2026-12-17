import { memo, type CSSProperties, type ReactNode } from "react";
import type { MemoryGame } from "@pkg/shared";

interface MemoryBoardProps {
  game: MemoryGame | null;
  rows: number;
  cols: number;
  /** Interaction allowed (running). */
  active: boolean;
  /** Hide the faces (paused) so the board can't be studied with the clock stopped. */
  concealed: boolean;
  onFlip: (cell: number) => void;
  overlay?: ReactNode;
}

type CardView = "down" | "up" | "matched";

const COMBO_MESSAGES = ["Nice!", "Great!", "Excellent!", "Perfect Combo!"];
/** Message for a streak of found pairs (2 → Nice! … 5+ → Perfect Combo!). */
export const comboMessage = (combo: number): string | null =>
  combo < 2 ? null : COMBO_MESSAGES[Math.min(combo, COMBO_MESSAGES.length + 1) - 2]!;

const Card = memo(function Card({
  cell, view, glyph, name, miss, fresh, active, onFlip,
}: {
  cell: number;
  view: CardView;
  glyph: string;
  name: string;
  miss: boolean;
  fresh: boolean;
  active: boolean;
  onFlip: (cell: number) => void;
}) {
  const faceUp = view !== "down";
  return (
    <button
      type="button"
      className={`mem-card mem-card--${view}${miss ? " mem-card--miss" : ""}${fresh ? " mem-card--fresh" : ""}`}
      style={{ ["--i" as string]: cell } as CSSProperties}
      data-cell={cell}
      aria-label={faceUp ? `${name}${view === "matched" ? " — пару знайдено" : ""}` : `Закрита картка ${cell + 1}`}
      aria-disabled={!active || faceUp}
      onClick={() => { if (active) onFlip(cell); }}
    >
      <span className="mem-card__inner">
        <span className="mem-card__back" aria-hidden />
        <span className="mem-card__front" aria-hidden>{glyph}</span>
      </span>
    </button>
  );
});

/**
 * Pure view of the engine: a grid of equally sized cards that flip with a CSS 3D transition.
 * The engine decides what a click does, so a third card, an open card or a found pair is inert.
 */
export const MemoryBoard = ({ game, rows, cols, active, concealed, onFlip, overlay }: MemoryBoardProps) => {
  const style = { ["--cols" as string]: cols, ["--rows" as string]: rows } as CSSProperties;
  const lastMatch = game?.lastMatch ?? null;
  const combo = lastMatch ? comboMessage(lastMatch.combo) : null;
  const cls = [
    "mem-board",
    concealed ? "mem-board--concealed" : "",
    game?.hintActive ? "mem-board--hint" : "",
    game?.over && game.won ? "mem-board--won" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="mem-stage">
      <div className={cls} style={style} role="group" aria-label={`Поле Memory ${rows}×${cols}`}>
        {Array.from({ length: rows * cols }, (_, i) => {
          const card = game?.cards[i];
          const matched = card?.state === "matched";
          // While paused only found pairs stay visible.
          const faceUp = !!game && !!card && (concealed ? matched : game.isFaceUp(i));
          return (
            <Card
              key={i}
              cell={i}
              view={matched ? "matched" : faceUp ? "up" : "down"}
              glyph={card && (!concealed || matched) ? card.symbol[0] : ""}
              name={card?.symbol[1] ?? ""}
              miss={!!game?.pending && (game.pending.a === i || game.pending.b === i)}
              fresh={!!lastMatch && !game?.over && lastMatch.cards.includes(i)}
              active={active}
              onFlip={onFlip}
            />
          );
        })}
        {lastMatch && combo && !concealed && (
          <div key={lastMatch.id} className={`mem-combo mem-combo--${Math.min(lastMatch.combo, 5)}`} role="status">
            {combo} <small>×{lastMatch.combo} · +{lastMatch.points}</small>
          </div>
        )}
      </div>
      {overlay && <div className="game-overlay mem-overlay">{overlay}</div>}
    </div>
  );
};
