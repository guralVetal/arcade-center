import { SHAPES, type PieceType } from "@pkg/shared";
import { PIECE_COLORS } from "./colors.js";

/** Small centered preview of a piece in its spawn orientation. */
export const NextPiece = ({ type }: { type: PieceType | undefined }) => {
  if (!type) return <div className="cube-lines-next" />;
  const cells = SHAPES[type][0]!;
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const w = Math.max(...cells.map((c) => c.x)) - minX + 1;
  const h = Math.max(...cells.map((c) => c.y)) - minY + 1;
  return (
    <div className="cube-lines-next" aria-label={`Наступна фігура: ${type}`}>
      <div className="cube-lines-next__grid" style={{ gridTemplateColumns: `repeat(${w}, var(--next-cell))`, gridTemplateRows: `repeat(${h}, var(--next-cell))` }}>
        {cells.map((c, i) => (
          <div
            key={i}
            className="cube-lines-mino cube-lines-mino--static"
            style={{ gridColumn: c.x - minX + 1, gridRow: c.y - minY + 1, ["--piece" as string]: PIECE_COLORS[type] }}
          />
        ))}
      </div>
    </div>
  );
};
