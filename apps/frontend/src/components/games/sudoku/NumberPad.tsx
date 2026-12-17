import { Badge, Button, Tooltip } from "antd";
import {
  BulbOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  EditOutlined,
  RedoOutlined,
  ThunderboltOutlined,
  UndoOutlined,
} from "@ant-design/icons";

export interface NumberPadProps {
  /** Placements left per digit (index = digit). */
  remaining: number[];
  notesMode: boolean;
  disabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hintsLeft: number;
  /** Shown only in "check on demand" mode. */
  showCheck: boolean;
  onDigit: (d: number) => void;
  onErase: () => void;
  onToggleNotes: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHint: () => void;
  onCheck: () => void;
  onAutoNotes: () => void;
}

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Digits 1–9 (with how many are left; a completed digit is marked) and the action buttons. Large
 * touch targets: this is the main input on phones and tablets.
 */
export const NumberPad = (p: NumberPadProps) => (
  <div className="sdk-pad" aria-label="Цифрова клавіатура">
    <div className="sdk-actions">
      <Tooltip title="Скасувати (Ctrl+Z)">
        <Button icon={<UndoOutlined />} disabled={p.disabled || !p.canUndo} onClick={p.onUndo}>Undo</Button>
      </Tooltip>
      <Tooltip title="Повторити (Ctrl+Shift+Z)">
        <Button icon={<RedoOutlined />} disabled={p.disabled || !p.canRedo} onClick={p.onRedo}>Redo</Button>
      </Tooltip>
      <Tooltip title="Очистити клітинку (Backspace / Delete)">
        <Button icon={<ClearOutlined />} disabled={p.disabled} onClick={p.onErase}>Erase</Button>
      </Tooltip>
      <Tooltip title="Режим нотаток (N)">
        <Button
          icon={<EditOutlined />}
          type={p.notesMode ? "primary" : "default"}
          aria-pressed={p.notesMode}
          disabled={p.disabled}
          onClick={p.onToggleNotes}
        >
          Notes {p.notesMode ? "ON" : "OFF"}
        </Button>
      </Tooltip>
      <Tooltip title="Підказка (H)">
        <Badge count={Number.isFinite(p.hintsLeft) ? p.hintsLeft : "∞"} showZero size="small" color={p.hintsLeft > 0 ? "#22c55e" : "#64748b"}>
          <Button icon={<BulbOutlined />} disabled={p.disabled || p.hintsLeft <= 0} onClick={p.onHint}>Hint</Button>
        </Badge>
      </Tooltip>
      <Tooltip title="Заповнити нотатки кандидатами">
        <Button icon={<ThunderboltOutlined />} disabled={p.disabled} onClick={p.onAutoNotes}>Auto Notes</Button>
      </Tooltip>
      {p.showCheck && (
        <Tooltip title="Перевірити введені числа">
          <Button icon={<CheckCircleOutlined />} disabled={p.disabled} onClick={p.onCheck}>Check</Button>
        </Tooltip>
      )}
    </div>
    <div className={`sdk-digits${p.notesMode ? " sdk-digits--notes" : ""}`}>
      {DIGITS.map((d) => {
        const left = p.remaining[d] ?? 0;
        const done = left <= 0;
        return (
          <button
            key={d}
            type="button"
            className={`sdk-digit${done ? " sdk-digit--done" : ""}`}
            disabled={p.disabled || (done && !p.notesMode)}
            aria-label={done ? `${d} — усі розміщено` : `${d}, залишилось ${left}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => p.onDigit(d)}
          >
            <span className="sdk-digit__n">{d}</span>
            <span className="sdk-digit__left">{done ? "✓" : left}</span>
          </button>
        );
      })}
    </div>
  </div>
);
