import { memo, type ReactNode } from "react";
import {
  sudokuBoxOf,
  sudokuColOf,
  sudokuConflicts,
  sudokuRowOf,
  type SudokuGame,
} from "@pkg/shared";

/** Visual state bits of a cell (a number keeps memoised cells cheap to compare). */
export const CellFlag = {
  given: 1,
  hint: 2,
  selected: 4,
  peer: 8,
  same: 16,
  error: 32,
  conflict: 64,
} as const;

interface CellProps {
  index: number;
  value: number;
  notes: number;
  flags: number;
  /** Digit whose notes are highlighted (identical-number highlighting), 0 = none. */
  noteHighlight: number;
  onSelect: (cell: number) => void;
}

const NOTE_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const cellLabel = (index: number, value: number, flags: number, notes: number) => {
  const pos = `Рядок ${sudokuRowOf(index) + 1}, стовпець ${sudokuColOf(index) + 1}`;
  if (value) {
    const kind = flags & CellFlag.given ? "початкове" : flags & CellFlag.hint ? "підказка" : flags & CellFlag.error ? "помилка" : "введене";
    return `${pos}: ${value} (${kind})`;
  }
  const n = NOTE_DIGITS.filter((d) => notes & (1 << (d - 1)));
  return n.length ? `${pos}: порожня, нотатки ${n.join(" ")}` : `${pos}: порожня`;
};

export const SudokuCell = memo(function SudokuCell({ index, value, notes, flags, noteHighlight, onSelect }: CellProps) {
  const r = sudokuRowOf(index);
  const c = sudokuColOf(index);
  const cls = [
    "sdk-cell",
    flags & CellFlag.given ? "sdk-cell--given" : value ? "sdk-cell--user" : "",
    flags & CellFlag.hint ? "sdk-cell--hint" : "",
    flags & CellFlag.selected ? "sdk-cell--selected" : "",
    flags & CellFlag.peer ? "sdk-cell--peer" : "",
    flags & CellFlag.same ? "sdk-cell--same" : "",
    flags & CellFlag.error ? "sdk-cell--error" : "",
    flags & CellFlag.conflict ? "sdk-cell--conflict" : "",
    c % 3 === 2 && c !== 8 ? "sdk-cell--box-r" : "",
    r % 3 === 2 && r !== 8 ? "sdk-cell--box-b" : "",
  ].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      role="gridcell"
      className={cls}
      aria-label={cellLabel(index, value, flags, notes)}
      aria-selected={(flags & CellFlag.selected) !== 0}
      data-cell={index}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onSelect(index)}
    >
      {value ? (
        <span className="sdk-cell__value">{value}</span>
      ) : notes ? (
        <span className="sdk-notes" aria-hidden>
          {NOTE_DIGITS.map((d) => (
            <span key={d} className={noteHighlight === d && notes & (1 << (d - 1)) ? "sdk-note sdk-note--same" : "sdk-note"}>
              {notes & (1 << (d - 1)) ? d : ""}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  );
});

export interface SudokuBoardProps {
  game: SudokuGame | null;
  selected: number | null;
  highlightIdentical: boolean;
  /** Hide digits (pause) so the board can't be studied with the clock stopped. */
  concealed: boolean;
  onSelect: (cell: number) => void;
  overlay?: ReactNode;
}

/** The 9×9 grid (DOM, square at any width) with highlighting of the selected cell's units. */
export const SudokuBoard = ({ game, selected, highlightIdentical, concealed, onSelect, overlay }: SudokuBoardProps) => {
  const values = game?.values;
  // Cheap (81 × 20 comparisons); the cells themselves are memoised.
  const conflicts = values ? sudokuConflicts(values) : new Set<number>();
  const selValue = selected !== null && values ? values[selected]! : 0;

  const cells = [];
  for (let i = 0; i < 81; i++) {
    const value = concealed || !game ? 0 : game.values[i]!;
    let flags = 0;
    if (game && !concealed) {
      if (game.isGiven(i)) flags |= CellFlag.given;
      if (game.isHinted(i)) flags |= CellFlag.hint;
      if (game.isError(i)) flags |= CellFlag.error;
      if (conflicts.has(i) && !game.isGiven(i)) flags |= CellFlag.conflict;
      if (selected !== null) {
        if (i === selected) flags |= CellFlag.selected;
        else if (sudokuRowOf(i) === sudokuRowOf(selected) || sudokuColOf(i) === sudokuColOf(selected) || sudokuBoxOf(i) === sudokuBoxOf(selected)) flags |= CellFlag.peer;
        if (highlightIdentical && selValue && value === selValue && i !== selected) flags |= CellFlag.same;
      }
    }
    cells.push(
      <SudokuCell
        key={i}
        index={i}
        value={value}
        notes={concealed || !game ? 0 : game.notes[i]!}
        flags={flags}
        noteHighlight={highlightIdentical ? selValue : 0}
        onSelect={onSelect}
      />,
    );
  }

  return (
    <div className="sdk-board-wrap">
      <div className={`sdk-board${concealed ? " sdk-board--concealed" : ""}`} role="grid" aria-label="Поле судоку" aria-rowcount={9} aria-colcount={9}>
        {cells}
      </div>
      {overlay && <div className="game-overlay sdk-overlay">{overlay}</div>}
    </div>
  );
};
