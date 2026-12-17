/**
 * Canvas 2D renderer for Tower Defense. It only reads the engine (never changes it): the static
 * map is drawn once into an offscreen layer (per size / map), and every frame draws towers,
 * enemies (interpolated between simulation ticks), projectiles and short-lived effects that come
 * from the engine's fx queue. Angles (Math.atan2 etc.) are fine here — rendering never feeds back
 * into the deterministic simulation.
 */
import {
  TD_ABILITY_DEFS,
  TD_BOSSES,
  TD_CELL,
  TD_ENEMIES,
  TD_TOWERS,
  cellCenter,
  classifyCells,
  type TdAbility,
  type TdCellKind,
  type TdEnemy,
  type TdFx,
  type TdMapDef,
  type TdPoint,
  type TdTower,
  type TdTowerType,
  type TowerDefenseGame,
} from "@pkg/shared";

export interface TdView {
  /** Cell under the pointer (or the touch-preview cell). */
  hoverCell: number | null;
  /** Tower type chosen in the shop (build mode). */
  buildType: TdTowerType | null;
  /** Selected built tower. */
  selectedCell: number | null;
  /** Targeted ability waiting for a point. */
  aimAbility: TdAbility | null;
}

interface Effect {
  fx: TdFx;
  start: number;
  dur: number;
}

const TAU = Math.PI * 2;

/** Small deterministic hash (decor placement noise). */
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

const FX_DURATION: Partial<Record<TdFx["kind"], number>> = {
  beam: 110, chain: 170, frost: 160, impact: 380, kill: 850, heal: 550, summon: 600, shield: 500,
  build: 500, upgrade: 650, sell: 900, ability: 900, leak: 450, shot: 90,
};

export class TdRenderer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private bg: HTMLCanvasElement | null = null;
  private bgKey = "";
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private effects: Effect[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null; // jsdom / no canvas support
    }
    this.ctx = ctx;
  }

  get available() {
    return this.ctx !== null;
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = Math.min(3, Math.max(1, dpr));
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.bgKey = "";
  }

  /** World → screen transform (the map keeps its proportions, centred). */
  layout(map: TdMapDef) {
    const W = map.cols * TD_CELL;
    const H = map.rows * TD_CELL;
    const scale = Math.min(this.cssW / W, this.cssH / H);
    return { W, H, scale, ox: (this.cssW - W * scale) / 2, oy: (this.cssH - H * scale) / 2 };
  }

  consume(fx: TdFx[], now: number) {
    for (const f of fx) {
      const dur = FX_DURATION[f.kind];
      if (dur) this.effects.push({ fx: f, start: now, dur });
    }
    if (this.effects.length > 400) this.effects.splice(0, this.effects.length - 400);
  }

  render(game: TowerDefenseGame | null, map: TdMapDef, view: TdView, alpha: number, now: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const { W, H, scale, ox, oy } = this.layout(map);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale * this.dpr, 0, 0, scale * this.dpr, ox * this.dpr, oy * this.dpr);

    this.ensureBackground(map, scale);
    if (this.bg) ctx.drawImage(this.bg, 0, 0, W, H);

    if (game) {
      this.drawBuildOverlay(ctx, game, view);
      this.drawSelection(ctx, game, view);
      this.drawTowers(ctx, game, view, now);
      this.drawEnemies(ctx, game, alpha, now);
      this.drawProjectiles(ctx, game, alpha);
    }
    this.drawEffects(ctx, now);
    if (game) {
      this.drawAim(ctx, game, view);
      this.drawOverlays(ctx, game, W, H, now);
    }
    this.effects = this.effects.filter((e) => now - e.start < e.dur);
  }

  // --- Static map layer ---------------------------------------------------------------------

  private ensureBackground(map: TdMapDef, scale: number) {
    const key = `${map.id}:${this.canvas.width}x${this.canvas.height}`;
    if (key === this.bgKey && this.bg) return;
    this.bgKey = key;
    const W = map.cols * TD_CELL;
    const H = map.rows * TD_CELL;
    const k = scale * this.dpr;
    const layer = document.createElement("canvas");
    layer.width = Math.max(1, Math.round(W * k));
    layer.height = Math.max(1, Math.round(H * k));
    const ctx = layer.getContext("2d");
    if (!ctx) { this.bg = null; return; }
    ctx.scale(k, k);
    const kinds = classifyCells(map);
    const t = map.theme;

    // Grass: a soft checkerboard with blades of grass.
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? t.grass : t.grassAlt;
        ctx.fillRect(c * TD_CELL, r * TD_CELL, TD_CELL, TD_CELL);
        const n = r * map.cols + c;
        ctx.strokeStyle = "rgba(20, 60, 20, 0.35)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          const x = c * TD_CELL + hash(n * 7 + i) * TD_CELL;
          const y = r * TD_CELL + hash(n * 13 + i) * TD_CELL;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 1.5, y - 4);
          ctx.stroke();
        }
      }
    }

    // The road: dark edge, sandy surface, wheel ruts.
    const pts = map.path.map((p) => cellCenter(p.c, p.r));
    const road = (width: number, color: string, dash: number[] = []) => {
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    };
    road(TD_CELL * 0.98, t.pathEdge);
    road(TD_CELL * 0.8, t.path);
    road(TD_CELL * 0.36, "rgba(120, 90, 50, 0.18)");
    road(2, "rgba(255, 255, 255, 0.18)", [6, 10]);

    // Decorations.
    for (const d of map.decor) this.drawDecor(ctx, d.kind, (d.c + 0.5) * TD_CELL, (d.r + 0.5) * TD_CELL, d.r * map.cols + d.c, kinds);

    // Spawn gate and the base.
    const spawnIndex = kinds.indexOf("spawn");
    if (spawnIndex >= 0) this.drawGate(ctx, cellCenter(spawnIndex % map.cols, Math.floor(spawnIndex / map.cols)));
    const last = map.path[map.path.length - 1]!;
    this.drawCastle(ctx, cellCenter(last.c, last.r));

    // Subtle grid on buildable grass.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = 1;
    kinds.forEach((kind, i) => {
      if (kind !== "grass") return;
      ctx.strokeRect((i % map.cols) * TD_CELL + 0.5, Math.floor(i / map.cols) * TD_CELL + 0.5, TD_CELL - 1, TD_CELL - 1);
    });
    this.bg = layer;
  }

  private drawDecor(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, seed: number, _kinds: TdCellKind[]) {
    const j = (hash(seed) - 0.5) * 6;
    switch (kind) {
      case "tree":
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(x + 4, y + 14, 15, 6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#6b4423";
        ctx.fillRect(x - 3, y + 2, 6, 13);
        ctx.fillStyle = "#1f6b2a";
        ctx.beginPath(); ctx.arc(x + j, y - 4, 16, 0, TAU); ctx.fill();
        ctx.fillStyle = "#2f8a3a";
        ctx.beginPath(); ctx.arc(x - 5 + j, y - 8, 9, 0, TAU); ctx.fill();
        break;
      case "pine":
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(x + 3, y + 16, 12, 5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#5b3a1e";
        ctx.fillRect(x - 2.5, y + 8, 5, 9);
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i % 2 ? "#14532d" : "#166534";
          ctx.beginPath();
          ctx.moveTo(x, y - 20 + i * 8);
          ctx.lineTo(x - 14 + i * 2, y + 2 + i * 6);
          ctx.lineTo(x + 14 - i * 2, y + 2 + i * 6);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case "rock":
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(x + 3, y + 10, 16, 6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#78716c";
        ctx.beginPath();
        ctx.moveTo(x - 15, y + 8); ctx.lineTo(x - 10, y - 8); ctx.lineTo(x + 2, y - 13); ctx.lineTo(x + 14, y - 3); ctx.lineTo(x + 13, y + 9);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#a8a29e";
        ctx.beginPath(); ctx.moveTo(x - 9, y - 6); ctx.lineTo(x + 1, y - 11); ctx.lineTo(x + 3, y - 2); ctx.closePath(); ctx.fill();
        break;
      case "pond": {
        ctx.fillStyle = "#1d4ed8";
        ctx.beginPath(); ctx.roundRect(x - 24, y - 24, 48, 48, 14); ctx.fill();
        ctx.fillStyle = "#3b82f6";
        ctx.beginPath(); ctx.roundRect(x - 20, y - 20, 40, 40, 12); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x + j, y + j, 6, 0.2, 2.2); ctx.stroke();
        break;
      }
      case "flowers":
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = ["#f472b6", "#facc15", "#f8fafc", "#c084fc"][i % 4]!;
          ctx.beginPath();
          ctx.arc(x + (hash(seed + i) - 0.5) * 34, y + (hash(seed * 3 + i) - 0.5) * 34, 2.6, 0, TAU);
          ctx.fill();
        }
        break;
      case "bush":
        ctx.fillStyle = "#166534";
        ctx.beginPath(); ctx.arc(x - 7, y + 2, 10, 0, TAU); ctx.arc(x + 7, y + 3, 9, 0, TAU); ctx.arc(x, y - 5, 10, 0, TAU); ctx.fill();
        break;
      default:
        break;
    }
  }

  private drawGate(ctx: CanvasRenderingContext2D, p: TdPoint) {
    ctx.fillStyle = "#3f3f46";
    ctx.fillRect(p.x - 24, p.y - 26, 8, 52);
    ctx.fillRect(p.x - 24, p.y - 26, 30, 8);
    ctx.fillRect(p.x - 24, p.y + 18, 30, 8);
    const g = ctx.createRadialGradient(p.x - 16, p.y, 2, p.x - 16, p.y, 22);
    g.addColorStop(0, "rgba(192, 132, 252, 0.95)");
    g.addColorStop(1, "rgba(76, 29, 149, 0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x - 16, p.y, 22, 0, TAU); ctx.fill();
  }

  private drawCastle(ctx: CanvasRenderingContext2D, p: TdPoint) {
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 20, 24, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(p.x - 20, p.y - 10, 40, 30);
    ctx.fillStyle = "#94a3b8";
    for (let i = 0; i < 5; i++) ctx.fillRect(p.x - 20 + i * 9, p.y - 16, 5, 7);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(p.x - 7, p.y - 26, 14, 18);
    ctx.fillStyle = "#475569";
    ctx.beginPath(); ctx.roundRect(p.x - 6, p.y + 6, 12, 14, [6, 6, 0, 0]); ctx.fill();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 26); ctx.lineTo(p.x, p.y - 40); ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 40); ctx.lineTo(p.x + 13, p.y - 35); ctx.lineTo(p.x, p.y - 30); ctx.closePath(); ctx.fill();
  }

  // --- Dynamic layers -----------------------------------------------------------------------

  private cellXY(game: TowerDefenseGame, cell: number) {
    return { c: cell % game.map.cols, r: Math.floor(cell / game.map.cols) };
  }

  private drawBuildOverlay(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, view: TdView) {
    if (!view.buildType || game.over) return;
    // Every free buildable cell is gently marked.
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    for (let i = 0; i < game.cells.length; i++) {
      if (!game.canBuildOn(i)) continue;
      const { c, r } = this.cellXY(game, i);
      ctx.fillRect(c * TD_CELL + 3, r * TD_CELL + 3, TD_CELL - 6, TD_CELL - 6);
    }
    if (view.hoverCell === null) return;
    const { c, r } = this.cellXY(game, view.hoverCell);
    const ok = game.buildBlocker(view.buildType, view.hoverCell) === null;
    const p = cellCenter(c, r);
    const def = TD_TOWERS[view.buildType];
    this.rangeCircle(ctx, p.x, p.y, def.levels[0].range, ok ? "74, 222, 128" : "248, 113, 113");
    ctx.fillStyle = ok ? "rgba(74, 222, 128, 0.35)" : "rgba(248, 113, 113, 0.4)";
    ctx.strokeStyle = ok ? "#4ade80" : "#f87171";
    ctx.lineWidth = 2;
    ctx.fillRect(c * TD_CELL + 1, r * TD_CELL + 1, TD_CELL - 2, TD_CELL - 2);
    ctx.strokeRect(c * TD_CELL + 1, r * TD_CELL + 1, TD_CELL - 2, TD_CELL - 2);
    if (ok) {
      ctx.globalAlpha = 0.65;
      this.drawTowerBody(ctx, { type: view.buildType, level: 1, x: p.x, y: p.y, aimX: p.x + 10, aimY: p.y, lastShotTick: -100 }, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  private rangeCircle(ctx: CanvasRenderingContext2D, x: number, y: number, range: number, rgb: string) {
    ctx.fillStyle = `rgba(${rgb}, 0.12)`;
    ctx.strokeStyle = `rgba(${rgb}, 0.75)`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(x, y, range, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawSelection(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, view: TdView) {
    if (view.selectedCell === null) return;
    const tower = game.towerOn(view.selectedCell);
    if (!tower) return;
    const range = TD_TOWERS[tower.type].levels[tower.level - 1]!.range;
    this.rangeCircle(ctx, tower.x, tower.y, range, "250, 204, 21");
  }

  private drawTowers(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, view: TdView, now: number) {
    const sorted = [...game.towers].sort((a, b) => a.y - b.y);
    for (const t of sorted) {
      const selected = view.selectedCell === t.cell;
      if (selected) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(t.x - 23, t.y - 23, 46, 46, 8); ctx.stroke();
      }
      this.drawTowerBody(ctx, t, game.tick, now);
    }
  }

  /** One tower: stone base, a type-specific top turned toward its last target, level pips. */
  private drawTowerBody(
    ctx: CanvasRenderingContext2D,
    t: Pick<TdTower, "type" | "level" | "x" | "y" | "aimX" | "aimY" | "lastShotTick">,
    tick: number, now: number,
  ) {
    const def = TD_TOWERS[t.type];
    const { x, y } = t;
    const angle = Math.atan2(t.aimY - y, t.aimX - x);
    const recoil = Math.max(0, 4 - (tick - t.lastShotTick)) * 1.2;
    // Shadow + base.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(x + 3, y + 16, 19, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = t.level === 3 ? "#78716c" : "#57534e";
    ctx.beginPath(); ctx.roundRect(x - 18, y - 14, 36, 32, 6); ctx.fill();
    ctx.fillStyle = "#a8a29e";
    ctx.beginPath(); ctx.roundRect(x - 18, y - 16, 36, 10, 4); ctx.fill();
    if (t.level === 3) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - 18, y - 16, 36, 34, 6); ctx.stroke();
    }

    ctx.save();
    ctx.translate(x, y - 6);
    switch (t.type) {
      case "archer": {
        ctx.fillStyle = "#92400e";
        ctx.fillRect(-11, -8, 22, 16);
        ctx.fillStyle = "#65a30d";
        ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(0, -22 - t.level * 2); ctx.lineTo(14, -8); ctx.closePath(); ctx.fill();
        ctx.rotate(angle);
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(4 - recoil, 0, 9, -1.1, 1.1); ctx.stroke();
        if (t.level >= 3) { ctx.beginPath(); ctx.arc(1 - recoil, 0, 9, -1.1, 1.1); ctx.stroke(); }
        break;
      }
      case "cannon": {
        ctx.fillStyle = "#292524";
        ctx.beginPath(); ctx.arc(0, 0, 11 + t.level, 0, TAU); ctx.fill();
        ctx.rotate(angle);
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(2 - recoil, -4 - t.level * 0.6, 18, 8 + t.level * 1.2);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(18 - recoil, -4, 3, 8);
        break;
      }
      case "ice": {
        const pulse = 1 + Math.sin(now / 300) * 0.06;
        const g = ctx.createRadialGradient(0, -4, 1, 0, -4, 18);
        g.addColorStop(0, "rgba(207, 250, 254, 0.9)");
        g.addColorStop(1, "rgba(103, 232, 249, 0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, -4, 18, 0, TAU); ctx.fill();
        ctx.fillStyle = "#67e8f9";
        ctx.beginPath();
        ctx.moveTo(0, -20 * pulse); ctx.lineTo(9, -4); ctx.lineTo(0, 10 * pulse); ctx.lineTo(-9, -4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#ecfeff";
        ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(4, -5); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        if (t.level >= 2) {
          ctx.fillStyle = "#a5f3fc";
          ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(-7, -2); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(7, -2); ctx.lineTo(12, 4); ctx.closePath(); ctx.fill();
        }
        break;
      }
      case "laser": {
        ctx.fillStyle = "#475569";
        ctx.beginPath(); ctx.arc(0, 0, 12, Math.PI, 0); ctx.lineTo(12, 4); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#94a3b8";
        ctx.beginPath(); ctx.arc(0, -2, 8, 0, TAU); ctx.fill();
        ctx.rotate(angle);
        ctx.fillStyle = "#334155";
        ctx.fillRect(2, -3, 15 + t.level * 2, 6);
        ctx.fillStyle = "#f43f5e";
        ctx.shadowColor = "#f43f5e";
        ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(17 + t.level * 2, 0, 3.2, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0;
        break;
      }
      case "poison": {
        ctx.fillStyle = "#1c1917";
        ctx.beginPath(); ctx.ellipse(0, 2, 14, 10, 0, 0, Math.PI); ctx.lineTo(-14, -2); ctx.lineTo(14, -2); ctx.fill();
        ctx.fillStyle = "#84cc16";
        ctx.beginPath(); ctx.ellipse(0, -2, 13, 5, 0, 0, TAU); ctx.fill();
        for (let i = 0; i < 2 + t.level; i++) {
          const ph = (now / 600 + i * 0.37) % 1;
          ctx.fillStyle = `rgba(190, 242, 100, ${1 - ph})`;
          ctx.beginPath(); ctx.arc(-8 + i * 6, -4 - ph * 16, 2 + ph * 2, 0, TAU); ctx.fill();
        }
        break;
      }
      case "tesla": {
        ctx.fillStyle = "#334155";
        ctx.fillRect(-4, -10, 8, 18);
        ctx.strokeStyle = "#c4b5fd";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, 4 - i * 5, 8 - i, 2.5, 0, 0, TAU); ctx.stroke(); }
        const g = ctx.createRadialGradient(0, -16, 1, 0, -16, 10 + t.level * 2);
        g.addColorStop(0, "#f5f3ff");
        g.addColorStop(0.5, "#a78bfa");
        g.addColorStop(1, "rgba(124, 58, 237, 0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, -16, 10 + t.level * 2, 0, TAU); ctx.fill();
        if (Math.floor(now / 90) % 3 === 0) {
          ctx.strokeStyle = "#ede9fe";
          ctx.lineWidth = 1;
          const a = (now / 70) % TAU;
          ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(Math.cos(a) * 10, -16 + Math.sin(a) * 10); ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();

    // Level pips.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < t.level ? def.color : "rgba(255,255,255,0.18)";
      ctx.beginPath(); ctx.arc(x - 8 + i * 8, y + 13, 2.6, 0, TAU); ctx.fill();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, alpha: number, now: number) {
    const list = [...game.enemies].sort((a, b) => Number(a.flying) - Number(b.flying) || a.y - b.y);
    for (const e of list) {
      const x = e.px + (e.x - e.px) * alpha;
      const y = e.py + (e.y - e.py) * alpha;
      this.drawEnemy(ctx, e, x, y, game.tick, now);
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: TdEnemy, x: number, y: number, tick: number, now: number) {
    const r = e.radius;
    const lift = e.flying ? 14 + Math.sin(now / 200 + e.id) * 2 : 0;
    // Shadow.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(x + 2, y + r * 0.7, r * (e.flying ? 0.8 : 1), r * 0.35, 0, 0, TAU); ctx.fill();
    const cy = y - lift - (e.flying ? 0 : Math.abs(Math.sin(now / 140 + e.id)) * 1.5);
    const color = e.boss ? TD_BOSSES[e.boss].color : TD_ENEMIES[e.type as Exclude<typeof e.type, "boss">].color;

    ctx.save();
    ctx.translate(x, cy);
    if (e.elite) {
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 10;
    }
    switch (e.type) {
      case "basic":
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        break;
      case "fast":
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.ellipse(0, 0, r * 1.3, r * 0.85, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "rgba(254, 240, 138, 0.7)";
        ctx.lineWidth = 1.5;
        for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-r * 1.6, i * 4); ctx.lineTo(-r * 2.6, i * 4); ctx.stroke(); }
        break;
      case "tank":
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.roundRect(-r, -r, r * 2, r * 2, 5); ctx.fill();
        ctx.fillStyle = "#57534e";
        ctx.fillRect(-r + 3, -r + 3, r * 2 - 6, 5);
        ctx.fillRect(-r + 3, r - 8, r * 2 - 6, 5);
        break;
      case "armored":
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.fillStyle = "#475569";
        ctx.beginPath(); ctx.arc(0, -2, r * 0.8, Math.PI, 0); ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-r * 0.55, -3, r * 1.1, 2.5);
        break;
      case "healer": {
        const glow = 0.4 + Math.sin(now / 250 + e.id) * 0.2;
        ctx.fillStyle = `rgba(74, 222, 128, ${glow})`;
        ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, TAU); ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(0, -r - 2); ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#f0fdf4";
        ctx.fillRect(-1.5, -5, 3, 10);
        ctx.fillRect(-5, -1.5, 10, 3);
        break;
      }
      case "flying": {
        const flap = Math.sin(now / 70 + e.id) * 0.6;
        ctx.fillStyle = "#a855f7";
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(s * r * 1.6, -r * (1 + flap), s * r * 2.2, r * 0.2 * flap);
          ctx.quadraticCurveTo(s * r, r * 0.4, 0, 0);
          ctx.fill();
        }
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.ellipse(0, 0, r * 0.75, r, 0, 0, TAU); ctx.fill();
        break;
      }
      case "boss": {
        const def = TD_BOSSES[e.boss ?? "warlord"];
        ctx.fillStyle = def.color;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.arc(0, 4, r * 0.75, 0, Math.PI); ctx.fill();
        // Crown.
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(-r * 0.6, -r * 0.7); ctx.lineTo(-r * 0.6, -r * 1.25); ctx.lineTo(-r * 0.3, -r * 0.95); ctx.lineTo(0, -r * 1.35);
        ctx.lineTo(r * 0.3, -r * 0.95); ctx.lineTo(r * 0.6, -r * 1.25); ctx.lineTo(r * 0.6, -r * 0.7); ctx.closePath(); ctx.fill();
        // Angry eyes.
        ctx.fillStyle = "#fef08a";
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.15, 3.5, 0, TAU); ctx.arc(r * 0.35, -r * 0.15, 3.5, 0, TAU); ctx.fill();
        if (e.shieldUntil > tick) {
          ctx.strokeStyle = `rgba(147, 197, 253, ${0.6 + Math.sin(now / 80) * 0.3})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, r + 7, 0, TAU); ctx.stroke();
          ctx.fillStyle = "rgba(147, 197, 253, 0.18)";
          ctx.fill();
        }
        break;
      }
    }
    ctx.shadowBlur = 0;
    // Eyes for the small ones.
    if (e.type === "basic" || e.type === "fast" || e.type === "tank") {
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.2, 2.4, 0, TAU); ctx.arc(r * 0.3, -r * 0.2, 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = "#111";
      ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.2, 1.2, 0, TAU); ctx.arc(r * 0.35, -r * 0.2, 1.2, 0, TAU); ctx.fill();
    }
    // Hit flash.
    if (tick - e.hitTick < 3) {
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    }
    // Status effects.
    if (e.slowUntil > tick && e.slow > 0) {
      ctx.strokeStyle = "rgba(165, 243, 252, 0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r + 3, 0, TAU); ctx.stroke();
      ctx.fillStyle = "rgba(165, 243, 252, 0.25)";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    }
    if (e.poisonUntil > tick) {
      for (let i = 0; i < 3; i++) {
        const ph = (now / 500 + i / 3 + e.id * 0.1) % 1;
        ctx.fillStyle = `rgba(163, 230, 53, ${1 - ph})`;
        ctx.beginPath(); ctx.arc(-r + i * r, -r - ph * 10, 2, 0, TAU); ctx.fill();
      }
    }
    if (e.stunUntil > tick) {
      ctx.fillStyle = "#fde047";
      for (let i = 0; i < 3; i++) {
        const a = now / 150 + (i * TAU) / 3;
        ctx.beginPath(); ctx.arc(Math.cos(a) * (r + 2), -r - 4 + Math.sin(a) * 3, 2, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();

    // Health bar (always for bosses, otherwise once hurt).
    if (e.hp < e.maxHp || e.boss) {
      const w = e.boss ? 44 : Math.max(18, r * 2.2);
      const top = cy - r - (e.boss ? 18 : 9);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x - w / 2 - 1, top - 1, w + 2, 5);
      const k = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = k > 0.6 ? "#4ade80" : k > 0.3 ? "#facc15" : "#ef4444";
      ctx.fillRect(x - w / 2, top, w * k, 3);
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, alpha: number) {
    for (const p of game.projectiles) {
      const x = p.px + (p.x - p.px) * alpha;
      const y = p.py + (p.y - p.py) * alpha;
      if (p.kind === "arrow") {
        const a = Math.atan2(p.ty - y, p.tx - x);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(4, 0); ctx.stroke();
        ctx.fillStyle = "#e5e7eb";
        ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(2, -3); ctx.lineTo(2, 3); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (p.kind === "shell") {
        ctx.fillStyle = "#111827";
        ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(249, 115, 22, 0.8)";
        ctx.beginPath(); ctx.arc(x - 1.5, y - 1.5, 1.8, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = "rgba(132, 204, 22, 0.9)";
        ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(217, 249, 157, 0.9)";
        ctx.beginPath(); ctx.arc(x - 2, y - 2, 2, 0, TAU); ctx.fill();
      }
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D, now: number) {
    for (const ef of this.effects) {
      const k = Math.min(1, (now - ef.start) / ef.dur);
      const fade = 1 - k;
      const f = ef.fx;
      switch (f.kind) {
        case "beam":
          ctx.strokeStyle = `rgba(251, 113, 133, ${fade})`;
          ctx.lineWidth = 2 + f.power * 2;
          ctx.shadowColor = "#f43f5e";
          ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.moveTo(f.x, f.y - 8); ctx.lineTo(f.tx, f.ty); ctx.stroke();
          ctx.strokeStyle = `rgba(255, 241, 242, ${fade})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(f.x, f.y - 8); ctx.lineTo(f.tx, f.ty); ctx.stroke();
          ctx.shadowBlur = 0;
          break;
        case "chain":
          ctx.strokeStyle = `rgba(221, 214, 254, ${fade})`;
          ctx.lineWidth = 2.2;
          ctx.shadowColor = "#a78bfa";
          ctx.shadowBlur = 12;
          ctx.beginPath();
          f.points.forEach((p, i) => {
            if (i === 0) { ctx.moveTo(p.x, p.y); return; }
            const prev = f.points[i - 1]!;
            for (let s = 1; s <= 4; s++) {
              const jx = s < 4 ? (hash(i * 31 + s + Math.floor(now / 40)) - 0.5) * 12 : 0;
              const jy = s < 4 ? (hash(i * 17 + s + Math.floor(now / 40)) - 0.5) * 12 : 0;
              ctx.lineTo(prev.x + ((p.x - prev.x) * s) / 4 + jx, prev.y + ((p.y - prev.y) * s) / 4 + jy);
            }
          });
          ctx.stroke();
          ctx.shadowBlur = 0;
          break;
        case "frost":
          ctx.strokeStyle = `rgba(165, 243, 252, ${fade})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(f.x, f.y - 10); ctx.lineTo(f.tx, f.ty); ctx.stroke();
          ctx.fillStyle = `rgba(236, 254, 255, ${fade})`;
          ctx.beginPath(); ctx.arc(f.tx, f.ty, 6 * (1 + k), 0, TAU); ctx.fill();
          break;
        case "impact":
          if (f.attack === "venom") {
            ctx.fillStyle = `rgba(132, 204, 22, ${0.35 * fade})`;
            ctx.beginPath(); ctx.arc(f.x, f.y, f.radius * (0.6 + k * 0.4), 0, TAU); ctx.fill();
          } else {
            ctx.fillStyle = `rgba(251, 146, 60, ${0.55 * fade})`;
            ctx.beginPath(); ctx.arc(f.x, f.y, f.radius * (0.3 + k * 0.7), 0, TAU); ctx.fill();
            ctx.strokeStyle = `rgba(254, 215, 170, ${fade})`;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          break;
        case "kill": {
          ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * fade})`;
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU;
            ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * k * 18, f.y + Math.sin(a) * k * 18, 2.5 * fade + 0.5, 0, TAU); ctx.fill();
          }
          ctx.fillStyle = `rgba(250, 204, 21, ${fade})`;
          ctx.font = `bold ${f.boss ? 18 : 12}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(`+${f.gold}`, f.x, f.y - 14 - k * 22);
          break;
        }
        case "heal":
        case "summon":
          ctx.strokeStyle = f.kind === "heal" ? `rgba(74, 222, 128, ${fade})` : `rgba(192, 132, 252, ${fade})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(f.x, f.y, (f.kind === "heal" ? f.radius : 40) * k, 0, TAU); ctx.stroke();
          break;
        case "build":
        case "upgrade":
          ctx.strokeStyle = f.kind === "build" ? `rgba(255, 255, 255, ${fade})` : `rgba(250, 204, 21, ${fade})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(f.x, f.y, 14 + k * 20, 0, TAU); ctx.stroke();
          if (f.kind === "upgrade") {
            ctx.fillStyle = `rgba(250, 204, 21, ${fade})`;
            ctx.font = "bold 13px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`Lv ${f.level}`, f.x, f.y - 26 - k * 10);
          }
          break;
        case "sell":
          ctx.fillStyle = `rgba(250, 204, 21, ${fade})`;
          ctx.font = "bold 14px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`+${f.gold}`, f.x, f.y - 10 - k * 24);
          break;
        case "ability":
          this.drawAbilityEffect(ctx, f.ability, f.x, f.y, f.points, k);
          break;
        default:
          break;
      }
    }
  }

  private drawAbilityEffect(ctx: CanvasRenderingContext2D, ability: TdAbility, x: number, y: number, points: TdPoint[] | undefined, k: number) {
    const fade = 1 - k;
    if (ability === "fireBomb") {
      const r = TD_ABILITY_DEFS.fireBomb.radius!;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * (0.4 + k * 0.6));
      g.addColorStop(0, `rgba(254, 240, 138, ${fade})`);
      g.addColorStop(0.4, `rgba(249, 115, 22, ${0.8 * fade})`);
      g.addColorStop(1, `rgba(185, 28, 28, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * (0.4 + k * 0.6), 0, TAU); ctx.fill();
    } else if (ability === "airStrike" && points) {
      points.forEach((p, i) => {
        const local = Math.min(1, Math.max(0, (k - i * 0.08) / 0.5));
        if (local <= 0 || local >= 1) return;
        ctx.fillStyle = `rgba(251, 146, 60, ${1 - local})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, TD_ABILITY_DEFS.airStrike.radius! * (0.3 + local * 0.7), 0, TAU); ctx.fill();
      });
      // The plane crossing the strip.
      const first = points[0]!;
      const last = points[points.length - 1]!;
      const px = first.x + (last.x - first.x) * k;
      const py = first.y + (last.y - first.y) * k - 40;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(last.y - first.y, last.x - first.x));
      ctx.fillStyle = `rgba(30, 41, 59, ${fade})`;
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-12, -4); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
      ctx.fillRect(-4, -14, 6, 28);
      ctx.fillRect(-14, -6, 4, 12);
      ctx.restore();
    } else if (ability === "goldBonus") {
      ctx.fillStyle = `rgba(250, 204, 21, ${0.25 * fade})`;
      ctx.fillRect(0, 0, 2000, 2000);
    } else if (ability === "freeze") {
      ctx.fillStyle = `rgba(186, 230, 253, ${0.35 * fade})`;
      ctx.fillRect(0, 0, 2000, 2000);
    }
  }

  private drawAim(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, view: TdView) {
    if (!view.aimAbility || view.hoverCell === null) return;
    const def = TD_ABILITY_DEFS[view.aimAbility];
    const { c, r } = this.cellXY(game, view.hoverCell);
    const p = cellCenter(c, r);
    ctx.strokeStyle = "rgba(251, 146, 60, 0.95)";
    ctx.fillStyle = "rgba(251, 146, 60, 0.18)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(p.x, p.y, view.aimAbility === "airStrike" ? 60 : def.radius ?? 60, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(p.x - 8, p.y); ctx.lineTo(p.x + 8, p.y); ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x, p.y + 8); ctx.stroke();
  }

  private drawOverlays(ctx: CanvasRenderingContext2D, game: TowerDefenseGame, W: number, H: number, now: number) {
    // Freeze / gold bonus tints while active.
    if (game.freezeUntil > game.tick) {
      ctx.fillStyle = "rgba(186, 230, 253, 0.12)";
      ctx.fillRect(0, 0, W, H);
    }
    if (game.goldBonusUntil > game.tick) {
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.5 + Math.sin(now / 200) * 0.25})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, W - 6, H - 6);
    }
    // Base hit flash.
    const leak = this.effects.find((e) => e.fx.kind === "leak");
    if (leak) {
      const k = 1 - Math.min(1, (now - leak.start) / leak.dur);
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, "rgba(220, 38, 38, 0)");
      g.addColorStop(1, `rgba(220, 38, 38, ${0.45 * k})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // Boss health bar.
    const boss = game.activeBoss;
    if (boss && boss.boss) {
      const def = TD_BOSSES[boss.boss];
      const w = Math.min(420, W * 0.6);
      const x = (W - w) / 2;
      ctx.fillStyle = "rgba(2, 6, 23, 0.8)";
      ctx.beginPath(); ctx.roundRect(x - 8, 6, w + 16, 30, 8); ctx.fill();
      ctx.fillStyle = "#450a0a";
      ctx.fillRect(x, 22, w, 8);
      ctx.fillStyle = boss.shieldUntil > game.tick ? "#93c5fd" : "#dc2626";
      ctx.fillRect(x, 22, (w * Math.max(0, boss.hp)) / boss.maxHp, 8);
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`👑 ${def.nameUk} · ${Math.ceil(boss.hp).toLocaleString("uk-UA")} HP`, W / 2, 18);
    }
  }
}
