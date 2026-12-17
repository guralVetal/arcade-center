import { useEffect, useRef, type ReactNode } from "react";

const REPEAT_DELAY_MS = 170;
const REPEAT_INTERVAL_MS = 55;

/** Touch button that fires once on press and, with `repeat`, auto-repeats while held. */
export const PadButton = ({
  label, icon, repeat, onAction, className,
}: { label: string; icon: ReactNode; repeat?: boolean; onAction: () => void; className?: string }) => {
  const timers = useRef<{ delay?: number; interval?: number }>({});
  const stop = () => {
    window.clearTimeout(timers.current.delay);
    window.clearInterval(timers.current.interval);
  };
  useEffect(() => stop, []);

  return (
    <button
      type="button"
      className={`game-pad__btn${className ? ` ${className}` : ""}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        stop();
        onAction();
        if (repeat) {
          timers.current.delay = window.setTimeout(() => {
            timers.current.interval = window.setInterval(onAction, REPEAT_INTERVAL_MS);
          }, REPEAT_DELAY_MS);
        }
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {icon}
    </button>
  );
};
