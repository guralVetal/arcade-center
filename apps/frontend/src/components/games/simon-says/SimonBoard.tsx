import { memo, type CSSProperties, type ReactNode } from "react";
import { SIMON_BUTTONS, type SimonGame } from "@pkg/shared";

/** Keyboard keys by button position: a 2×2 block for four buttons, 3×2 for six. */
export const SIMON_KEYS: Record<number, readonly string[]> = {
  4: ["KeyQ", "KeyW", "KeyA", "KeyS"],
  6: ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS", "KeyD"],
};
export const simonKeyLabel = (buttons: number, index: number): string =>
  (SIMON_KEYS[buttons]?.[index] ?? "").replace("Key", "");

/** Button for a key press: digits 1…N or the positional letters. */
export const simonButtonForKey = (code: string, buttons: number): number | null => {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (digit) {
    const n = Number(digit[1]) - 1;
    return n < buttons ? n : null;
  }
  const i = SIMON_KEYS[buttons]?.indexOf(code) ?? -1;
  return i >= 0 ? i : null;
};

export type SimonButtonState = "idle" | "lit" | "pressed" | "wrong" | "expected";

interface SimonButtonProps {
  index: number;
  buttons: number;
  state: SimonButtonState;
  /** The player's turn: the button reacts to hover and press. */
  enabled: boolean;
  onPress: (button: number) => void;
}

/**
 * One coloured pad. `pointerdown` covers mouse, touch and pen with no tap delay and no ghost
 * click; a `click` is only used when it comes from the keyboard (detail 0), so one physical
 * press is never delivered twice.
 */
export const SimonButton = memo(function SimonButton({ index, buttons, state, enabled, onPress }: SimonButtonProps) {
  const info = SIMON_BUTTONS[index]!;
  return (
    <button
      type="button"
      className={`ss-btn ss-btn--${state}${enabled ? " ss-btn--enabled" : ""}`}
      style={{ ["--c" as string]: info.color } as CSSProperties}
      data-button={index}
      data-state={state}
      aria-label={`${info.label} (${info.note})`}
      aria-pressed={state === "lit" || state === "pressed"}
      aria-disabled={!enabled}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        onPress(index);
      }}
      onClick={(e) => { if (e.detail === 0) onPress(index); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="ss-btn__key" aria-hidden>{simonKeyLabel(buttons, index)}</span>
    </button>
  );
});

interface SimonBoardProps {
  game: SimonGame | null;
  /** Buttons to draw when there is no game yet (menu preview). */
  buttons: number;
  /** Interaction allowed (the game is running). */
  active: boolean;
  onPress: (button: number) => void;
  overlay?: ReactNode;
  /** Non-blocking message shown over the pad (round complete, wrong). */
  banner?: ReactNode;
  /** Rendered above the pad (the status line). */
  children?: ReactNode;
}

/**
 * Pure view of the engine: which button is lit comes straight from the engine's clock, so the
 * light, the tone and the rules can never disagree. Presses are forwarded blindly — the engine
 * ignores them unless it is the player's turn.
 */
export const SimonBoard = ({ game, buttons, active, onPress, overlay, banner, children }: SimonBoardProps) => {
  const count = game?.buttons ?? buttons;
  const demo = active ? game?.demoButton ?? null : null;
  const pressed = active ? game?.pressedButton ?? null : null;
  const mistake = game && (game.phase === "wrong" || game.phase === "over") ? game.lastMistake : null;
  const enabled = active && !!game?.acceptsInput;
  const stateOf = (i: number): SimonButtonState => {
    if (mistake) {
      if (mistake.pressed === i) return "wrong";
      if (mistake.expected === i) return "expected";
      return "idle";
    }
    if (demo === i) return "lit";
    if (pressed === i) return "pressed";
    return "idle";
  };
  const cls = [
    "ss-pad", `ss-pad--${count}`,
    enabled ? "ss-pad--input" : "",
    game?.phase === "wrong" && active ? "ss-pad--shake" : "",
    game?.phase === "roundComplete" && active ? "ss-pad--success" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="ss-stage">
      {children}
      <div className="ss-pad-wrap">
        <div className={cls} role="group" aria-label={`Ігрове поле: ${count} кнопок`}>
          {Array.from({ length: count }, (_, i) => (
            <SimonButton key={i} index={i} buttons={count} state={stateOf(i)} enabled={enabled} onPress={onPress} />
          ))}
        </div>
        {banner}
      </div>
      {overlay && <div className="game-overlay ss-overlay">{overlay}</div>}
    </div>
  );
};
