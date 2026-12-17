import { memo, useEffect, useRef, type ReactNode } from "react";
import { PB_HEIGHT, PB_TICK_MS, PB_WIDTH, type PbTableDef, type PinballGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { PinballRenderer } from "./renderer.js";
import type { PinballAudio } from "./audio.js";
import type { PbControl } from "./controls.js";

interface PinballTableProps {
  /** Read every frame — the canvas has its own animation loop and never re-renders React. */
  gameRef: { current: PinballGame | null };
  table: PbTableDef;
  status: GameStatus;
  now: () => number;
  audio: PinballAudio;
  /** Touching the table: left half = left flipper, right half = right flipper, shooter lane = plunger. */
  onPress: (control: PbControl, source: string) => void;
  onRelease: (source: string) => void;
  overlay?: ReactNode;
}

/**
 * The table: a fixed 2:3 canvas scaled to the available space without distortion. Rendering runs
 * in its own requestAnimationFrame loop, separate from the fixed-step physics loop (which lives
 * in the shared game session), and interpolates between physics ticks.
 */
export const PinballTable = memo(({ gameRef, table, status, now, audio, onPress, onRelease, overlay }: PinballTableProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<PinballRenderer | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const props = useRef({ now, audio, table });
  props.current = { now, audio, table };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new PinballRenderer(canvas);
    rendererRef.current = renderer;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width || PB_WIDTH, rect.height || PB_HEIGHT, window.devicePixelRatio || 1);
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(wrap);
    window.addEventListener("resize", fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", fit);
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const renderer = rendererRef.current;
      const p = props.current;
      const game = gameRef.current;
      const st = statusRef.current;
      if (game) {
        const fx = game.drainFx();
        if (fx.length > 0) {
          renderer?.consume(fx, ts);
          p.audio.play(fx);
        }
      }
      if (!renderer?.available) return;
      const running = st === "running";
      const alpha = running && game ? Math.min(1, Math.max(0, (p.now() - game.t) / PB_TICK_MS)) : 1;
      renderer.render(st === "idle" || st === "starting" ? null : game, game?.table ?? p.table, alpha, running, ts);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [gameRef]);

  // While a game is on, touches on the table must not scroll or zoom the page.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const block = (e: TouchEvent) => { if (statusRef.current === "running") e.preventDefault(); };
    wrap.addEventListener("touchmove", block, { passive: false });
    return () => wrap.removeEventListener("touchmove", block);
  }, []);

  const zoneOf = (clientX: number, clientY: number): PbControl => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const scale = Math.min(rect.width / PB_WIDTH, rect.height / PB_HEIGHT) || 1;
    const x = (clientX - rect.left - (rect.width - PB_WIDTH * scale) / 2) / scale;
    const y = (clientY - rect.top - (rect.height - PB_HEIGHT * scale) / 2) / scale;
    if (x > 540 && y > 330) return "plunger";
    return x < 280 ? "left" : "right";
  };

  return (
    <div ref={wrapRef} className={`pb-stage${status === "running" ? " pb-stage--running" : ""}`}>
      <canvas
        ref={canvasRef}
        className="pb-canvas"
        role="img"
        aria-label={`Ігровий стіл ${table.name}`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          audio.unlock();
          if (statusRef.current !== "running") return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          onPress(zoneOf(e.clientX, e.clientY), `table-${e.pointerId}`);
        }}
        onPointerUp={(e) => onRelease(`table-${e.pointerId}`)}
        onPointerCancel={(e) => onRelease(`table-${e.pointerId}`)}
        onLostPointerCapture={(e) => onRelease(`table-${e.pointerId}`)}
      />
      {overlay && <div className="game-overlay pb-overlay">{overlay}</div>}
    </div>
  );
});
PinballTable.displayName = "PinballTable";
