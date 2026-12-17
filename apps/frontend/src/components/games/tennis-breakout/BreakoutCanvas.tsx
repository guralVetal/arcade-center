import { memo, useEffect, useRef, type ReactNode } from "react";
import { TB_HEIGHT, TB_WIDTH, type TennisBreakoutGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { BreakoutRenderer } from "./renderer.js";
import type { TennisAudio } from "./audio.js";

interface BreakoutCanvasProps {
  /** Read every frame — the canvas has its own animation loop and never re-renders React. */
  gameRef: { current: TennisBreakoutGame | null };
  status: GameStatus;
  now: () => number;
  audio: TennisAudio;
  /** Click / tap on the field: serve the ball (or continue after a level). */
  onLaunch: () => void;
  overlay?: ReactNode;
}

const TICK_MS = 50 / 3;
/** Pointer positions are sent to the engine at most this often (keeps the replay log small). */
const AIM_INTERVAL_MS = 33;
/** A touch that moves less than this is a tap (launch), not a drag. */
const TAP_SLOP = 12;

/**
 * The court: a fixed 4:3 canvas scaled to the available width. Rendering runs in its own
 * requestAnimationFrame loop (separate from the simulation loop), so React only re-renders the
 * HUD. The mouse moves the racket by hovering, a finger by dragging anywhere on the court; the
 * pointer target goes straight to the engine (no React re-render), throttled to ~30 Hz.
 */
export const BreakoutCanvas = memo(({ gameRef, status, now, audio, onLaunch, overlay }: BreakoutCanvasProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<BreakoutRenderer | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const props = useRef({ now, audio, onLaunch });
  props.current = { now, audio, onLaunch };
  /** Latest pointer x in field coordinates (null = no pointer over the court). */
  const pointer = useRef<{ x: number | null; sent: number | null; at: number }>({ x: null, sent: null, at: 0 });
  const touch = useRef<{ id: number; startX: number; startY: number; moved: boolean } | null>(null);

  // Renderer + resize handling.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new BreakoutRenderer(canvas);
    rendererRef.current = renderer;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width || TB_WIDTH, rect.height || TB_HEIGHT, window.devicePixelRatio || 1);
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

  // Render loop (+ throttled pointer → engine).
  useEffect(() => {
    let raf = 0;
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const renderer = rendererRef.current;
      const p = props.current;
      const game = gameRef.current;
      const st = statusRef.current;
      const running = st === "running";
      if (game) {
        const fx = game.drainFx();
        if (fx.length > 0) {
          renderer?.consume(fx);
          p.audio.play(fx);
        }
        const ptr = pointer.current;
        if (running && ptr.x !== null && ptr.x !== ptr.sent && ts - ptr.at >= AIM_INTERVAL_MS && !game.over) {
          game.input("aim", p.now(), ptr.x);
          ptr.sent = ptr.x;
          ptr.at = ts;
        }
      }
      if (!renderer?.available) return;
      const alpha = running && game ? Math.min(1, Math.max(0, (p.now() - game.t) / TICK_MS)) : 1;
      renderer.render(st === "idle" ? null : game, alpha, st !== "paused", ts);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [gameRef]);

  // While a game is on, touch gestures over the court must not scroll or zoom the page.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const block = (e: TouchEvent) => { if (statusRef.current === "running") e.preventDefault(); };
    wrap.addEventListener("touchmove", block, { passive: false });
    return () => wrap.removeEventListener("touchmove", block);
  }, []);

  const toFieldX = (clientX: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = ((clientX - rect.left) * TB_WIDTH) / (rect.width || TB_WIDTH);
    return Math.max(0, Math.min(TB_WIDTH, Math.round(x)));
  };

  return (
    <div ref={wrapRef} className={`tb-stage${status === "running" ? " tb-stage--running" : ""}`}>
      <canvas
        ref={canvasRef}
        className="tb-canvas"
        role="img"
        aria-label="Тенісний корт"
        onPointerDown={(e) => {
          audio.unlock();
          if (statusRef.current !== "running") return;
          if (e.pointerType === "mouse") {
            if (e.button === 0) onLaunch();
            return;
          }
          e.currentTarget.setPointerCapture?.(e.pointerId);
          touch.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
          pointer.current.x = toFieldX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") { pointer.current.x = toFieldX(e.clientX); return; }
          const t = touch.current;
          if (!t || t.id !== e.pointerId) return;
          if (Math.abs(e.clientX - t.startX) + Math.abs(e.clientY - t.startY) > TAP_SLOP) t.moved = true;
          pointer.current.x = toFieldX(e.clientX);
        }}
        onPointerUp={(e) => {
          const t = touch.current;
          if (!t || t.id !== e.pointerId) return;
          touch.current = null;
          if (!t.moved && statusRef.current === "running") onLaunch();
        }}
        onPointerCancel={() => { touch.current = null; }}
      />
      {overlay && <div className="game-overlay tb-overlay">{overlay}</div>}
    </div>
  );
});
BreakoutCanvas.displayName = "BreakoutCanvas";
