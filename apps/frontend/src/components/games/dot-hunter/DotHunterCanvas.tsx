import { memo, useEffect, useRef, type ReactNode } from "react";
import type { DotHunterGame, DhDir } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { DotHunterRenderer } from "./renderer.js";
import type { MusicTrack, DotHunterAudio } from "./audio.js";

interface DotHunterCanvasProps {
  /** Read every frame — the canvas has its own animation loop and never re-renders React. */
  gameRef: { current: DotHunterGame | null };
  status: GameStatus;
  now: () => number;
  audio: DotHunterAudio;
  /** Swipe on the board. */
  onDir: (dir: DhDir) => void;
  /** Tap on the board (start / next level). */
  onTap: () => void;
  overlay?: ReactNode;
}

const TICK_MS = 50 / 3;
/** A finger has to travel this far (CSS px) before it counts as a swipe. */
const SWIPE_MIN = 22;

/** Which loop fits the moment: the maze theme while playing, the frightened loop under a pellet. */
export const musicFor = (game: DotHunterGame | null, status: GameStatus): MusicTrack => {
  if (!game || status !== "running") return "off";
  if (game.phase === "playing") return game.frightTicks > 0 ? "fright" : "maze";
  return game.phase === "respawn" ? "maze" : "off";
};

/**
 * The maze: a 28 × 31 board scaled to the available space with square tiles. Rendering runs in
 * its own requestAnimationFrame loop (separate from the simulation loop), so React only re-renders
 * the HUD. Touch: swipe in any direction to steer (several swipes in one gesture work), tap to
 * start; while a game runs the board swallows touch scrolling so swipes never move the page.
 */
export const DotHunterCanvas = memo(({ gameRef, status, now, audio, onDir, onTap, overlay }: DotHunterCanvasProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<DotHunterRenderer | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const props = useRef({ now, audio, onDir, onTap });
  props.current = { now, audio, onDir, onTap };
  const touch = useRef<{ id: number; x: number; y: number; swiped: boolean } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new DotHunterRenderer(canvas);
    rendererRef.current = renderer;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width || 280, rect.height || 310, window.devicePixelRatio || 1);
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
          renderer?.consume(fx);
          p.audio.play(fx);
        }
      }
      p.audio.setMusic(musicFor(game, st));
      if (!renderer?.available) return;
      const running = st === "running";
      const alpha = running && game ? Math.min(1, Math.max(0, (p.now() - game.t) / TICK_MS)) : 1;
      renderer.render(st === "idle" ? null : game, alpha, st !== "paused", ts);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      props.current.audio.setMusic("off");
    };
  }, [gameRef]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const block = (e: TouchEvent) => { if (statusRef.current === "running") e.preventDefault(); };
    wrap.addEventListener("touchmove", block, { passive: false });
    return () => wrap.removeEventListener("touchmove", block);
  }, []);

  return (
    <div ref={wrapRef} className={`dh-stage${status === "running" ? " dh-stage--running" : ""}`}>
      <canvas
        ref={canvasRef}
        className="dh-canvas"
        role="img"
        aria-label="Лабіринт"
        onPointerDown={(e) => {
          audio.unlock();
          if (statusRef.current !== "running") return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false };
        }}
        onPointerMove={(e) => {
          const t = touch.current;
          if (!t || t.id !== e.pointerId) return;
          const dx = e.clientX - t.x;
          const dy = e.clientY - t.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
          onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
          // Keep tracking from here, so one continuous gesture can steer several turns.
          touch.current = { id: t.id, x: e.clientX, y: e.clientY, swiped: true };
        }}
        onPointerUp={(e) => {
          const t = touch.current;
          if (!t || t.id !== e.pointerId) return;
          touch.current = null;
          if (!t.swiped && statusRef.current === "running") onTap();
        }}
        onPointerCancel={() => { touch.current = null; }}
      />
      {overlay && <div className="game-overlay dh-overlay">{overlay}</div>}
    </div>
  );
});
DotHunterCanvas.displayName = "DotHunterCanvas";
