import { memo, useEffect, useRef, type ReactNode } from "react";
import { TD_CELL, TD_TICK_MS, type TdFx, type TdMapDef, type TowerDefenseGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { TdRenderer, type TdView } from "./renderer.js";
import type { TdAudio } from "./audio.js";

interface TdCanvasProps {
  /** Read every frame — the canvas has its own animation loop and never re-renders React. */
  gameRef: { current: TowerDefenseGame | null };
  /** Selection / build / aim state, also read every frame. */
  viewRef: { current: TdView };
  map: TdMapDef;
  status: GameStatus;
  now: () => number;
  audio: TdAudio;
  /** A click / tap on a map cell (`touch`: the pointer was a finger or pen). */
  onCell: (cell: number, touch: boolean) => void;
  /** Right click / long press: cancel the current tool. */
  onCancel: () => void;
  /** Engine effects of the frame (the page shows wave / boss banners from them). */
  onFx?: (fx: TdFx[]) => void;
  overlay?: ReactNode;
}

/**
 * The battlefield: a 5:3 canvas scaled to the available width without distortion and sharp on
 * high-DPI screens. Rendering runs in its own requestAnimationFrame loop, separate from the
 * fixed-step simulation (the shared game session), and interpolates between simulation ticks.
 */
export const TdCanvas = memo(({ gameRef, viewRef, map, status, now, audio, onCell, onCancel, onFx, overlay }: TdCanvasProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<TdRenderer | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const props = useRef({ now, audio, map, onFx });
  props.current = { now, audio, map, onFx };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new TdRenderer(canvas);
    rendererRef.current = renderer;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width || 960, rect.height || 576, window.devicePixelRatio || 1);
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
          p.onFx?.(fx);
        }
      }
      if (!renderer?.available) return;
      const running = st === "running";
      // Fraction of the next simulation tick already elapsed (smooth movement at any frame rate).
      const alpha = running && game && !game.over
        ? Math.min(1, Math.max(0, (game.simAt(p.now()) - game.tick * TD_TICK_MS) / TD_TICK_MS))
        : 1;
      renderer.render(st === "idle" || st === "starting" ? null : game, game?.map ?? p.map, viewRef.current, alpha, ts);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [gameRef, viewRef]);

  // While a game is on, touches on the map must not scroll or zoom the page.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const block = (e: TouchEvent) => { if (statusRef.current === "running" || statusRef.current === "paused") e.preventDefault(); };
    wrap.addEventListener("touchmove", block, { passive: false });
    return () => wrap.removeEventListener("touchmove", block);
  }, []);

  const cellAt = (clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return null;
    const rect = canvas.getBoundingClientRect();
    const m = gameRef.current?.map ?? map;
    const { scale, ox, oy } = renderer.layout(m);
    const x = (clientX - rect.left - ox) / scale;
    const y = (clientY - rect.top - oy) / scale;
    const c = Math.floor(x / TD_CELL);
    const r = Math.floor(y / TD_CELL);
    if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) return null;
    return r * m.cols + c;
  };

  return (
    <div ref={wrapRef} className={`td-stage${status === "running" ? " td-stage--running" : ""}`}>
      <canvas
        ref={canvasRef}
        className="td-canvas"
        role="img"
        aria-label={`Карта ${map.nameUk}`}
        onContextMenu={(e) => { e.preventDefault(); onCancel(); }}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          viewRef.current.hoverCell = cellAt(e.clientX, e.clientY);
        }}
        onPointerLeave={(e) => { if (e.pointerType !== "touch") viewRef.current.hoverCell = null; }}
        onPointerDown={(e) => {
          audio.unlock();
          if (e.button === 2) return;
          const cell = cellAt(e.clientX, e.clientY);
          if (cell !== null) onCell(cell, e.pointerType === "touch" || e.pointerType === "pen");
        }}
      />
      {overlay && <div className="game-overlay td-overlay">{overlay}</div>}
    </div>
  );
});
TdCanvas.displayName = "TdCanvas";
