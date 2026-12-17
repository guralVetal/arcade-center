import { memo, useEffect, useRef, type ReactNode } from "react";
import { SPACE_HEIGHT, SPACE_WIDTH, spaceMoveFor, type SpaceMove, type SpaceShooterGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { SpaceRenderer } from "./renderer.js";
import type { SpaceAudio } from "./audio.js";

export type QualitySetting = "auto" | "high" | "low";

interface SpaceCanvasProps {
  /** Read every frame — the canvas has its own animation loop and never re-renders React. */
  gameRef: { current: SpaceShooterGame | null };
  status: GameStatus;
  now: () => number;
  audio: SpaceAudio;
  quality: QualitySetting;
  /** Drag the ship with a finger / the mouse (the ship follows, auto-firing while held). */
  dragControl: boolean;
  onDragMove: (move: SpaceMove) => void;
  onDragFire: (on: boolean) => void;
  overlay?: ReactNode;
}

const TICK_MS = 50 / 3;
/** Drag: start moving on an axis beyond this distance, stop within the smaller one (no jitter). */
const DRAG_START = 18;
const DRAG_STOP = 12;
/** Touch: keep the ship above the finger so it stays visible. */
const TOUCH_OFFSET_Y = 70;

/**
 * The play field: a fixed 4:3 canvas scaled to the available space. Rendering runs in its own
 * requestAnimationFrame loop (separate from the simulation loop) so React only re-renders the
 * HUD; the loop is cancelled on unmount.
 */
export const SpaceCanvas = memo(({
  gameRef, status, now, audio, quality, dragControl, onDragMove, onDragFire, overlay,
}: SpaceCanvasProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SpaceRenderer | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const props = useRef({ now, audio, quality, dragControl, onDragMove, onDragFire });
  props.current = { now, audio, quality, dragControl, onDragMove, onDragFire };
  const drag = useRef<{ id: number; x: number; y: number; axisX: number; axisY: number; sent: SpaceMove } | null>(null);

  // Renderer + resize handling.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new SpaceRenderer(canvas);
    rendererRef.current = renderer;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width || SPACE_WIDTH, rect.height || SPACE_HEIGHT, window.devicePixelRatio || 1);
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

  // Render loop.
  useEffect(() => {
    let raf = 0;
    let slowFrames = 0;
    let fastFrames = 0;
    let last = performance.now();
    let auto: "high" | "low" = "high";
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const renderer = rendererRef.current;
      if (!renderer?.available) return;
      const p = props.current;
      // Adaptive quality: sustained slow frames drop to "low", sustained fast ones go back.
      const dt = ts - last;
      last = ts;
      if (p.quality === "auto") {
        if (dt > 24) { slowFrames++; fastFrames = 0; } else if (dt < 18) { fastFrames++; slowFrames = Math.max(0, slowFrames - 1); }
        if (auto === "high" && slowFrames > 90) { auto = "low"; slowFrames = 0; }
        if (auto === "low" && fastFrames > 600) { auto = "high"; fastFrames = 0; }
        renderer.setQuality(auto);
      } else renderer.setQuality(p.quality);

      const game = gameRef.current;
      const st = statusRef.current;
      const running = st === "running";
      if (game) {
        const fx = game.drainFx();
        if (fx.length > 0) {
          renderer.consume(fx);
          p.audio.play(fx);
        }
      }
      if (running && game && drag.current) steer(game, p);
      const alpha = running && game ? Math.min(1, Math.max(0, (p.now() - game.t) / TICK_MS)) : 1;
      renderer.render(st === "idle" ? null : game, alpha, st !== "paused", ts);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [gameRef]);

  /** Drag control: digital 8-way moves towards the pointer, with hysteresis per axis. */
  const steer = (game: SpaceShooterGame, p: typeof props.current) => {
    const d = drag.current!;
    const dx = d.x - game.player.x;
    const dy = d.y - game.player.y;
    d.axisX = Math.abs(dx) > DRAG_START ? Math.sign(dx) : Math.abs(dx) < DRAG_STOP ? 0 : d.axisX;
    d.axisY = Math.abs(dy) > DRAG_START ? Math.sign(dy) : Math.abs(dy) < DRAG_STOP ? 0 : d.axisY;
    const move = spaceMoveFor(d.axisX, d.axisY);
    if (move !== d.sent) {
      d.sent = move;
      p.onDragMove(move);
    }
  };

  const toField = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = SPACE_WIDTH / (rect.width || SPACE_WIDTH);
    return {
      x: (e.clientX - rect.left) * sx,
      y: (e.clientY - rect.top) * sx - (e.pointerType === "touch" ? TOUCH_OFFSET_Y : 0),
    };
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    drag.current = null;
    props.current.onDragMove("stop");
    props.current.onDragFire(false);
  };

  // While a game is on, touch gestures over the field must not scroll or zoom the page.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const block = (e: TouchEvent) => { if (statusRef.current === "running") e.preventDefault(); };
    wrap.addEventListener("touchmove", block, { passive: false });
    return () => wrap.removeEventListener("touchmove", block);
  }, []);

  return (
    <div ref={wrapRef} className={`ss-stage${status === "running" ? " ss-stage--running" : ""}`}>
      <canvas
        ref={canvasRef}
        className="ss-canvas"
        role="img"
        aria-label="Космічне ігрове поле"
        onPointerDown={(e) => {
          audio.unlock();
          // Mouse drag always works; touch drag only in the "drag" scheme (the joystick scheme
          // keeps the field free of accidental touches).
          if ((!dragControl && e.pointerType === "touch") || statusRef.current !== "running") return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { id: e.pointerId, ...toField(e), axisX: 0, axisY: 0, sent: "stop" };
          onDragFire(true);
        }}
        onPointerMove={(e) => {
          if (!drag.current || drag.current.id !== e.pointerId) return;
          Object.assign(drag.current, toField(e));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
      {overlay && <div className="game-overlay ss-overlay">{overlay}</div>}
    </div>
  );
});
SpaceCanvas.displayName = "SpaceCanvas";
