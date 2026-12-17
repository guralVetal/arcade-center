/**
 * Canvas 2D renderer for DotHunter.
 *
 * The maze (neon outlines, ghost door) is drawn once per maze and size into an offscreen canvas
 * and blitted every frame; dots, the bonus item, actors, popups and particles are drawn on top.
 * Actor positions are interpolated between simulation ticks (`alpha`), so movement stays smooth
 * at any refresh rate. The renderer only reads the engine — it never changes the game.
 */
import {
  DH_BONUS_INFO,
  DH_COLS,
  DH_ROWS,
  DH_TILE,
  DH_TIMING,
  DH_CELL,
  msToTicks,
  parsePmMaze,
  dhIndex,
  type DotHunterGame,
  type DhBonusKind,
  type DhDir,
  type DhFx,
  type DhGhost,
  type DhMaze,
  type DhMazeId,
} from "@pkg/shared";

/** Logical board size in CSS pixels at scale 1 (24 px per tile). */
export const DH_TILE_PX = 24;
export const DH_BOARD_W = DH_COLS * DH_TILE_PX;
export const DH_BOARD_H = DH_ROWS * DH_TILE_PX;

const MAZE_COLORS: Record<DhMazeId, { wall: string; glow: string; fill: string }> = {
  circuit: { wall: "#60a5fa", glow: "#2563eb", fill: "#0b1640" },
  crossroads: { wall: "#c084fc", glow: "#7c3aed", fill: "#1e0b3a" },
  labyrinth: { wall: "#2dd4bf", glow: "#0d9488", fill: "#042f2e" },
  fortress: { wall: "#fb7185", glow: "#e11d48", fill: "#3b0a17" },
};

const FRIGHT_BODY = "#2f3dff";
const FRIGHT_FLASH = "#f1f5ff";
const PLAYER_COLOR = "#ffc93c";
const WIDTH_UNITS = DH_COLS * DH_TILE;

interface Popup { x: number; y: number; text: string; color: string; born: number }
interface Particle { x: number; y: number; vx: number; vy: number; color: string; born: number; life: number }

const DIR_ANGLE: Record<DhDir, number> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

export class DotHunterRenderer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private scale = 1;
  private dpr = 1;
  private offX = 0;
  private offY = 0;
  private mazeCache: { key: string; canvas: HTMLCanvasElement } | null = null;
  private popups: Popup[] = [];
  private particles: Particle[] = [];
  private lastTs = 0;
  private lastFrozen: number | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d");
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  /** Fits the board into the given CSS size, keeping square tiles. */
  resize(cssW: number, cssH: number, dpr: number) {
    this.dpr = Math.min(3, Math.max(1, dpr));
    this.canvas.width = Math.max(1, Math.round(cssW * this.dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * this.dpr));
    this.scale = Math.min(cssW / DH_BOARD_W, cssH / DH_BOARD_H);
    this.offX = (cssW - DH_BOARD_W * this.scale) / 2;
    this.offY = (cssH - DH_BOARD_H * this.scale) / 2;
    this.mazeCache = null;
  }

  /** Turns engine effects into popups / particles. */
  consume(fx: readonly DhFx[]) {
    const now = this.lastTs;
    for (const f of fx) {
      switch (f.type) {
        case "ghostEaten":
          this.popups.push({ x: f.x, y: f.y, text: String(f.points), color: "#67e8f9", born: now });
          this.burst(f.x, f.y, "#93c5fd", 14);
          break;
        case "bonusEaten":
          this.popups.push({ x: f.x, y: f.y, text: String(f.points), color: "#fde68a", born: now });
          this.burst(f.x, f.y, DH_BONUS_INFO[f.kind].color, 16);
          break;
        case "pellet": this.burst(f.x, f.y, "#fff7d6", 10); break;
        case "death": this.burst(f.x, f.y, PLAYER_COLOR, 24); break;
        default: break;
      }
    }
  }

  private burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const v = 0.002 + Math.random() * 0.003; // tiles per ms
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, born: this.lastTs, life: 450 + Math.random() * 300 });
    }
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
  }

  render(game: DotHunterGame | null, alpha: number, animate: boolean, ts: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.lastTs = ts;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#04050d";
    ctx.fillRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    ctx.save();
    ctx.translate(this.offX, this.offY);
    ctx.scale(this.scale, this.scale);

    const mazeId: DhMazeId = game?.maze.id ?? "circuit";
    ctx.drawImage(this.mazeCanvas(game?.maze ?? parsePmMaze(mazeId)), 0, 0, DH_BOARD_W, DH_BOARD_H);
    if (!game) {
      ctx.restore();
      return;
    }
    // Animations freeze while paused (ts no longer advances them).
    const time = animate ? ts : this.lastFrozen ?? ts;
    if (animate) this.lastFrozen = ts;

    this.drawItems(ctx, game, time);
    if (game.bonus) this.drawBonus(ctx, game, time);
    for (const g of game.ghosts) this.drawGhost(ctx, game, g, alpha, time);
    this.drawPlayer(ctx, game, alpha, time);
    this.drawEffects(ctx, time);
    this.drawBanner(ctx, game);
    ctx.restore();
  }

  // --- maze ---

  private mazeCanvas(maze: DhMaze): HTMLCanvasElement {
    const id = maze.id;
    const px = Math.max(1, this.scale * this.dpr);
    const key = `${id}:${px.toFixed(3)}`;
    if (this.mazeCache?.key === key) return this.mazeCache.canvas;
    const c = document.createElement("canvas");
    c.width = Math.round(DH_BOARD_W * px);
    c.height = Math.round(DH_BOARD_H * px);
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.scale(px, px);
      this.drawMaze(ctx, maze, MAZE_COLORS[id]);
    }
    this.mazeCache = { key, canvas: c };
    return c;
  }

  private drawMaze(ctx: CanvasRenderingContext2D, maze: DhMaze, colors: { wall: string; glow: string; fill: string }) {
    const S = DH_TILE_PX;
    const cells = maze.cells;
    const isWall = (col: number, row: number) => {
      if (row < 0 || row >= DH_ROWS) return true;
      if (col < 0 || col >= DH_COLS) return cells[dhIndex(Math.max(0, Math.min(DH_COLS - 1, col)), row)] !== DH_CELL.tunnel;
      return cells[dhIndex(col, row)] === DH_CELL.wall;
    };
    // Soft wall fill.
    ctx.fillStyle = colors.fill;
    for (let r = 0; r < DH_ROWS; r++) for (let c = 0; c < DH_COLS; c++) if (isWall(c, r)) ctx.fillRect(c * S + 3, r * S + 3, S - 6, S - 6);

    // Outline segments along every wall side that faces a corridor; ends extend or retract so
    // convex and concave corners join cleanly.
    const inset = S * 0.32;
    const path = new Path2D();
    for (let r = 0; r < DH_ROWS; r++) {
      for (let c = 0; c < DH_COLS; c++) {
        if (!isWall(c, r)) continue;
        const x0 = c * S;
        const y0 = r * S;
        const x1 = x0 + S;
        const y1 = y0 + S;
        const end = (sideOpen: boolean, diagWall: boolean) => (sideOpen ? inset : diagWall ? -inset : 0);
        if (!isWall(c, r - 1)) {
          path.moveTo(x0 + end(!isWall(c - 1, r), isWall(c - 1, r - 1)), y0 + inset);
          path.lineTo(x1 - end(!isWall(c + 1, r), isWall(c + 1, r - 1)), y0 + inset);
        }
        if (!isWall(c, r + 1)) {
          path.moveTo(x0 + end(!isWall(c - 1, r), isWall(c - 1, r + 1)), y1 - inset);
          path.lineTo(x1 - end(!isWall(c + 1, r), isWall(c + 1, r + 1)), y1 - inset);
        }
        if (!isWall(c - 1, r)) {
          path.moveTo(x0 + inset, y0 + end(!isWall(c, r - 1), isWall(c - 1, r - 1)));
          path.lineTo(x0 + inset, y1 - end(!isWall(c, r + 1), isWall(c - 1, r + 1)));
        }
        if (!isWall(c + 1, r)) {
          path.moveTo(x1 - inset, y0 + end(!isWall(c, r - 1), isWall(c + 1, r - 1)));
          path.lineTo(x1 - inset, y1 - end(!isWall(c, r + 1), isWall(c + 1, r + 1)));
        }
      }
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = colors.glow;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 6;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 12;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 6;
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.wall;
    ctx.stroke(path);
    ctx.shadowBlur = 0;

    // Ghost door.
    for (let c = 0; c < DH_COLS; c++) {
      for (let r = 0; r < DH_ROWS; r++) {
        if (cells[dhIndex(c, r)] !== DH_CELL.door) continue;
        ctx.fillStyle = "#f9a8d4";
        ctx.fillRect(c * S, r * S + S * 0.42, S, S * 0.16);
      }
    }
  }

  // --- items ---

  private drawItems(ctx: CanvasRenderingContext2D, game: DotHunterGame, time: number) {
    const S = DH_TILE_PX;
    const items = game.items;
    ctx.fillStyle = "#ffe9c4";
    ctx.beginPath();
    for (let i = 0; i < items.length; i++) {
      if (items[i] !== 1) continue;
      const c = i % DH_COLS;
      const r = (i - c) / DH_COLS;
      ctx.moveTo(c * S + S / 2 + 2.6, r * S + S / 2);
      ctx.arc(c * S + S / 2, r * S + S / 2, 2.6, 0, Math.PI * 2);
    }
    ctx.fill();
    const pulse = 0.75 + 0.25 * Math.sin(time / 160);
    for (let i = 0; i < items.length; i++) {
      if (items[i] !== 2) continue;
      const c = i % DH_COLS;
      const r = (i - c) / DH_COLS;
      ctx.save();
      ctx.shadowColor = "#fff3c4";
      ctx.shadowBlur = 14 * pulse;
      ctx.fillStyle = "#fff6dc";
      ctx.beginPath();
      ctx.arc(c * S + S / 2, r * S + S / 2, 7 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawBonus(ctx: CanvasRenderingContext2D, game: DotHunterGame, time: number) {
    const b = game.bonus!;
    const warnTicks = msToTicks(2500);
    if (b.ticksLeft < warnTicks && Math.floor(time / 150) % 2 === 0) return;
    const S = DH_TILE_PX;
    const bob = Math.sin(time / 220) * 1.5;
    const appear = Math.min(1, (b.totalTicks - b.ticksLeft) / 20);
    ctx.save();
    ctx.translate(b.col * S + S / 2, b.row * S + S / 2 + bob);
    ctx.scale(appear, appear);
    drawBonusIcon(ctx, b.kind, S * 0.9, time);
    ctx.restore();
  }

  // --- actors ---

  private lerp(a: { x: number; y: number; px: number; py: number }, alpha: number): { x: number; y: number } {
    const wrap = Math.abs(a.x - a.px) > WIDTH_UNITS / 2;
    const x = wrap ? a.x : a.px + (a.x - a.px) * alpha;
    const y = a.py + (a.y - a.py) * alpha;
    return { x: (x / DH_TILE) * DH_TILE_PX, y: (y / DH_TILE) * DH_TILE_PX };
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, game: DotHunterGame, alpha: number, time: number) {
    const p = game.player;
    const { x, y } = this.lerp(p, alpha);
    const R = DH_TILE_PX * 0.72;
    let mouth = 0.08 + 0.26 * Math.abs(Math.sin((p.travelled / DH_TILE) * Math.PI));
    let scale = 1;
    if (game.phase === "dying") {
      const total = msToTicks(DH_TIMING.dyingMs);
      const k = 1 - game.phaseTicks / total;
      mouth = Math.min(1, k * 1.3);
      scale = 1 - Math.max(0, k - 0.75) * 4;
      if (scale <= 0) return;
    }
    if (game.invulnerableTicks > 0 && game.phase === "playing" && Math.floor(time / 110) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(DIR_ANGLE[p.dir]);
    ctx.scale(scale, scale);
    ctx.shadowColor = PLAYER_COLOR;
    ctx.shadowBlur = 12;
    const grad = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    grad.addColorStop(0, "#fff3b0");
    grad.addColorStop(0.55, PLAYER_COLOR);
    grad.addColorStop(1, "#f08c00");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, mouth * Math.PI, (2 - mouth) * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    if (game.phase !== "dying") {
      // Visor-style eye: our runner's signature.
      ctx.fillStyle = "#1f1300";
      ctx.beginPath();
      ctx.ellipse(R * 0.12, -R * 0.5, R * 0.2, R * 0.13, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(R * 0.18, -R * 0.54, R * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawGhost(ctx: CanvasRenderingContext2D, game: DotHunterGame, g: DhGhost, alpha: number, time: number) {
    if (game.phase === "dying" && game.phaseTicks < msToTicks(DH_TIMING.dyingMs) * 0.8) return;
    const pos = this.lerp(g, alpha);
    let { y } = pos;
    const { x } = pos;
    if (g.state === "house") y += Math.sin(time / 180 + g.index) * DH_TILE_PX * 0.25;
    const R = DH_TILE_PX * 0.7;
    const eyesOnly = g.state === "eaten" || g.state === "entering";
    const flashing = g.frightened && game.frightTicks < msToTicks(DH_TIMING.frightWarningMs) && Math.floor(time / 180) % 2 === 0;
    const body = g.frightened ? (flashing ? FRIGHT_FLASH : FRIGHT_BODY) : g.info.color;

    ctx.save();
    ctx.translate(x, y);
    if (!eyesOnly) {
      ctx.shadowColor = body;
      ctx.shadowBlur = 10;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, -R * 0.15, R, Math.PI, 0);
      const bottom = R * 0.95;
      ctx.lineTo(R, bottom);
      // Animated wavy hem.
      const waves = 4;
      const phase = Math.floor(time / 120) % 2;
      for (let i = waves; i >= 0; i--) {
        const wx = -R + (2 * R * i) / waves;
        const wy = bottom - ((i + phase) % 2 === 0 ? 0 : R * 0.28);
        ctx.lineTo(wx, wy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (g.frightened && !eyesOnly) {
      // Scared face.
      const face = flashing ? "#e11d48" : "#fde68a";
      ctx.fillStyle = face;
      ctx.fillRect(-R * 0.4, -R * 0.35, R * 0.22, R * 0.22);
      ctx.fillRect(R * 0.18, -R * 0.35, R * 0.22, R * 0.22);
      ctx.strokeStyle = face;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(-R * 0.55 + (R * 1.1 * i) / 6, R * 0.32 + (i % 2 ? -R * 0.12 : 0));
      ctx.stroke();
    } else {
      const v = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] }[g.dir];
      for (const side of [-1, 1]) {
        const ex = side * R * 0.36;
        const ey = -R * 0.25;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(ex + v[0]! * 1.5, ey + v[1]! * 1.5, R * 0.27, R * 0.33, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1e3a8a";
        ctx.beginPath();
        ctx.arc(ex + v[0]! * R * 0.15, ey + v[1]! * R * 0.17, R * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, time: number) {
    const unit = DH_TILE_PX / DH_TILE;
    this.particles = this.particles.filter((p) => time - p.born < p.life);
    for (const p of this.particles) {
      const age = time - p.born;
      const k = 1 - age / p.life;
      ctx.globalAlpha = Math.max(0, k);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * unit + p.vx * age * DH_TILE_PX, p.y * unit + p.vy * age * DH_TILE_PX, 2.2 * k + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.popups = this.popups.filter((p) => time - p.born < 1100);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 13px system-ui, sans-serif";
    for (const p of this.popups) {
      const age = time - p.born;
      ctx.globalAlpha = Math.max(0, 1 - age / 1100);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.fillText(p.text, p.x * unit, p.y * unit - age * 0.02);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  private drawBanner(ctx: CanvasRenderingContext2D, game: DotHunterGame) {
    let text: string | null = null;
    if (game.phase === "respawn") text = "READY!";
    else if (game.phase === "ready") text = `LEVEL ${game.level}`;
    if (!text) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 20px system-ui, sans-serif";
    ctx.fillStyle = "#ffe066";
    ctx.shadowColor = "#ffb703";
    ctx.shadowBlur = 12;
    ctx.fillText(text, DH_BOARD_W / 2, game.maze.bonusSpawn.row * DH_TILE_PX + DH_TILE_PX / 2);
    ctx.restore();
  }
}

/** Hand-drawn bonus icons (canvas primitives, centred at 0,0, roughly `size` px). */
export function drawBonusIcon(ctx: CanvasRenderingContext2D, kind: DhBonusKind, size: number, time = 0) {
  const r = size / 2;
  const glow = (c: string) => { ctx.shadowColor = c; ctx.shadowBlur = 8; };
  ctx.save();
  switch (kind) {
    case "cherry": {
      ctx.strokeStyle = "#65a30d";
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, r * 0.1); ctx.quadraticCurveTo(-r * 0.1, -r * 0.6, r * 0.45, -r * 0.8);
      ctx.moveTo(r * 0.35, r * 0.25); ctx.quadraticCurveTo(r * 0.3, -r * 0.4, r * 0.45, -r * 0.8);
      ctx.stroke();
      glow("#ef4444");
      ctx.fillStyle = "#ef4444";
      for (const [cx, cy] of [[-r * 0.4, r * 0.35], [r * 0.35, r * 0.5]] as const) {
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2); ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fecaca";
      ctx.beginPath(); ctx.arc(-r * 0.52, r * 0.22, r * 0.09, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "strawberry": {
      glow("#f43f5e");
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.35);
      ctx.quadraticCurveTo(0, -r * 0.65, r * 0.7, -r * 0.35);
      ctx.quadraticCurveTo(r * 0.55, r * 0.6, 0, r * 0.9);
      ctx.quadraticCurveTo(-r * 0.55, r * 0.6, -r * 0.7, -r * 0.35);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fef9c3";
      for (const [sx, sy] of [[-0.3, 0], [0.3, 0], [0, 0.3], [-0.15, 0.55], [0.15, 0.55], [0, -0.2]]) {
        ctx.fillRect(sx! * r - 1, sy! * r - 1, 2, 2);
      }
      ctx.fillStyle = "#22c55e";
      ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.45); ctx.lineTo(0, -r * 0.8); ctx.lineTo(r * 0.5, -r * 0.45); ctx.lineTo(0, -r * 0.3); ctx.fill();
      break;
    }
    case "orange":
    case "apple":
    case "melon": {
      const c = kind === "orange" ? "#fb923c" : kind === "apple" ? "#84cc16" : "#22c55e";
      glow(c);
      ctx.fillStyle = c;
      ctx.beginPath();
      if (kind === "melon") ctx.ellipse(0, r * 0.1, r * 0.85, r * 0.7, 0, 0, Math.PI * 2);
      else ctx.arc(0, r * 0.1, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (kind === "melon") {
        ctx.strokeStyle = "#14532d";
        ctx.lineWidth = 1.4;
        for (const k of [-0.45, 0, 0.45]) {
          ctx.beginPath(); ctx.ellipse(k * r, r * 0.1, r * 0.15, r * 0.62, 0, 0, Math.PI * 2); ctx.stroke();
        }
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.15, r * 0.15, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = r * 0.12;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.5); ctx.lineTo(r * 0.1, -r * 0.85); ctx.stroke();
      ctx.fillStyle = "#16a34a";
      ctx.beginPath(); ctx.ellipse(r * 0.32, -r * 0.72, r * 0.25, r * 0.12, -0.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "star": {
      glow("#facc15");
      ctx.fillStyle = "#facc15";
      ctx.rotate(Math.sin(time / 300) * 0.25);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.42 : r * 0.95;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "bell": {
      glow("#fde047");
      ctx.rotate(Math.sin(time / 120) * 0.2);
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.55);
      ctx.quadraticCurveTo(-r * 0.6, -r * 0.9, 0, -r * 0.85);
      ctx.quadraticCurveTo(r * 0.6, -r * 0.9, r * 0.8, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#a16207";
      ctx.beginPath(); ctx.arc(0, r * 0.68, r * 0.18, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "key": {
      glow("#38bdf8");
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = r * 0.22;
      ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.32, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * 0.12); ctx.lineTo(0, r * 0.9);
      ctx.moveTo(0, r * 0.55); ctx.lineTo(r * 0.35, r * 0.55);
      ctx.moveTo(0, r * 0.82); ctx.lineTo(r * 0.28, r * 0.82);
      ctx.stroke();
      break;
    }
    default: break;
  }
  ctx.restore();
}

export const DH_DIR_ARROW: Record<DhDir, string> = { up: "▲", down: "▼", left: "◀", right: "▶" };
