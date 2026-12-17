import { useRef, useState } from "react";
import { spaceMoveFor, type SpaceMove } from "@pkg/shared";

interface TouchControlsProps {
  scheme: "joystick" | "drag";
  disabled: boolean;
  bombs: number;
  canSwitch: boolean;
  firing: boolean;
  onMove: (move: SpaceMove) => void;
  onFire: (on: boolean) => void;
  onBomb: () => void;
  onSwitch: () => void;
}

const RADIUS = 48;
/** Share of the radius an axis must pass to count (8 directions, small dead zone). */
const AXIS = 0.38;

/**
 * Phone controls. Joystick scheme: stick on the left, held fire button on the right. Drag scheme
 * (one hand): the ship follows the finger on the field and fires while touched; only the bomb and
 * weapon buttons are shown.
 */
export const TouchControls = ({ scheme, disabled, bombs, canSwitch, firing, onMove, onFire, onBomb, onSwitch }: TouchControlsProps) => {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stick = useRef<{ id: number; cx: number; cy: number; sent: SpaceMove } | null>(null);

  const update = (clientX: number, clientY: number) => {
    const s = stick.current!;
    let dx = clientX - s.cx;
    let dy = clientY - s.cy;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > RADIUS) { dx = (dx / len) * RADIUS; dy = (dy / len) * RADIUS; }
    setKnob({ x: dx, y: dy });
    const ax = Math.abs(dx) > RADIUS * AXIS ? dx : 0;
    const ay = Math.abs(dy) > RADIUS * AXIS ? dy : 0;
    const move = spaceMoveFor(ax, ay);
    if (move !== s.sent) { s.sent = move; onMove(move); }
  };
  const release = () => {
    stick.current = null;
    setKnob({ x: 0, y: 0 });
    onMove("stop");
  };

  return (
    <div className={`ss-touch ss-touch--${scheme}${disabled ? " ss-touch--disabled" : ""}`}>
      {scheme === "joystick" && (
        <div
          className="ss-stick"
          aria-label="Джойстик"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            stick.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, sent: "stop" };
            update(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => { if (stick.current?.id === e.pointerId) update(e.clientX, e.clientY); }}
          onPointerUp={(e) => { if (stick.current?.id === e.pointerId) release(); }}
          onPointerCancel={release}
        >
          <span className="ss-stick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
      )}
      <div className="ss-touch__buttons">
        <button type="button" className="ss-btn ss-btn--small" disabled={!canSwitch} onPointerDown={(e) => { e.preventDefault(); onSwitch(); }} aria-label="Змінити зброю">
          ⇄
        </button>
        <button type="button" className="ss-btn ss-btn--bomb" disabled={bombs <= 0} onPointerDown={(e) => { e.preventDefault(); onBomb(); }} aria-label="Бомба">
          💣<small>{bombs}</small>
        </button>
        {scheme === "joystick" && (
          <button
            type="button"
            className={`ss-btn ss-btn--fire${firing ? " ss-btn--active" : ""}`}
            aria-label="Вогонь"
            onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); onFire(true); }}
            onPointerUp={() => onFire(false)}
            onPointerCancel={() => onFire(false)}
          >
            FIRE
          </button>
        )}
      </div>
      {scheme === "drag" && <p className="ss-touch__hint">Ведіть пальцем по полю — корабель летить за ним і стріляє</p>}
    </div>
  );
};
