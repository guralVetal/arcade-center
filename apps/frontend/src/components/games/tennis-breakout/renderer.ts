/**
 * Canvas 2D renderer for Tennis Breakout. It only reads the engine state (never changes it):
 * positions are interpolated between the last two simulation ticks, so motion is smooth on any
 * refresh rate while the game logic runs at a fixed 60 Hz. The court and the brick faces are
 * drawn once into cached canvases; particles, trails, floating texts, screen shake and flashes
 * are purely visual and live here, in bounded pools.
 */
import {
  TB_BALL,
  TB_BONUS_INFO,
  TB_BONUS_RULES,
  TB_BRICKS,
  TB_HEIGHT,
  TB_RACKET,
  TB_WIDTH,
  type TbBrick,
  type TbFx,
  type TennisBreakoutGame,
} from "@pkg/shared";

const W = TB_WIDTH;
const H = TB_HEIGHT;
const NET_Y = 330;
const MAX_PARTICLES = 320;
const MAX_TEXTS = 30;
const TRAIL = 7;

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string;
  /** 0 spark · 1 brick chunk (gravity, spin) · 2 confetti */
  kind: 0 | 1 | 2; rot: number; vr: number;
}
interface Ring { x: number; y: number; r: number; max: number; life: number; color: string; width: number }
interface FloatText { x: number; y: number; text: string; life: number; color: string; size: number }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Mixes a colour towards white (amount > 0) or black (amount < 0). */
const shade = (hex: string, amount: number): string => {
  const [r, g, b] = hexRgb(hex);
  const t = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  return `rgb(${Math.round(r + (t - r) * k)},${Math.round(g + (t - g) * k)},${Math.round(b + (t - b) * k)})`;
};
const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/** Small seeded RNG for stable crack shapes. */
const crackRng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

export class BreakoutRenderer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private cssW = W;
  private cssH = H;
  private dpr = 1;
  private court: HTMLCanvasElement | null = null;
  private brickSprites = new Map<string, HTMLCanvasElement>();
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  private trails = new Map<number, { x: number; y: number }[]>();
  private shake = 0;
  private flash = 0;
  private flashColor = "255,255,255";
  private lastFrame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false });
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  resize(cssW: number, cssH: number, devicePixelRatio: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = Math.min(2, devicePixelRatio);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    // Cached art is drawn at the new resolution on demand.
    this.court = null;
    this.brickSprites.clear();
  }

  private get scale(): number {
    return (this.cssW / W) * this.dpr;
  }

  // --- effects from the engine ---

  consume(fx: readonly TbFx[]) {
    for (const f of fx) {
      switch (f.type) {
        case "racketHit":
          this.rings.push({ x: f.x, y: f.y, r: 4, max: 22 + f.power * 14, life: 1, color: "#f8fafc", width: 2 });
          this.sparks(f.x, f.y, "#ecfccb", 4, 2);
          break;
        case "wallHit":
          this.sparks(f.x, f.y, "#cbd5e1", 3, 1.6);
          break;
        case "brickHit":
          this.sparks(f.x, f.y, f.color, 6, 2.4);
          break;
        case "steelHit":
          this.sparks(f.x, f.y, "#f8fafc", 7, 3);
          this.rings.push({ x: f.x, y: f.y, r: 4, max: 20, life: 1, color: "#cbd5e1", width: 2 });
          break;
        case "brickBreak":
          this.chunks(f.x, f.y, f.w, f.h, f.color, f.strong ? 16 : 10);
          this.sparks(f.x, f.y, shade(f.color, 0.4), f.strong ? 8 : 4, 3);
          if (f.strong) this.shake = Math.max(this.shake, 2.5);
          break;
        case "explosion":
          this.rings.push({ x: f.x, y: f.y, r: 10, max: 110, life: 1, color: "#fb923c", width: 6 });
          this.rings.push({ x: f.x, y: f.y, r: 4, max: 70, life: 1, color: "#fde68a", width: 3 });
          this.sparks(f.x, f.y, "#fdba74", 26, 6);
          this.sparks(f.x, f.y, "#fef08a", 14, 4);
          this.screenFlash("251,146,60", 0.22);
          this.shake = Math.max(this.shake, 9);
          break;
        case "combo":
          this.text(f.x, f.y - 22, `COMBO ×${f.multiplier}`, ["#fde047", "#fb923c", "#f472b6", "#a78bfa"][f.multiplier - 2] ?? "#fde047", 14 + f.multiplier * 2);
          break;
        case "points":
          this.text(f.x, f.y, `+${f.value}`, f.value >= 500 ? "#fde047" : "#f1f5f9", f.value >= 500 ? 18 : 12);
          break;
        case "bonusCollect": {
          const info = TB_BONUS_INFO[f.kind];
          this.rings.push({ x: f.x, y: f.y, r: 8, max: 46, life: 1, color: info.color, width: 3 });
          this.sparks(f.x, f.y, info.color, 12, 3.5);
          this.text(f.x, f.y - 26, info.title, info.color, 15);
          break;
        }
        case "mystery":
          for (const c of ["#14b8a6", "#a855f7", "#facc15"]) this.rings.push({ x: f.x, y: f.y, r: 6, max: 36 + this.rings.length % 3 * 10, life: 1, color: c, width: 2 });
          break;
        case "shieldSave":
          this.rings.push({ x: f.x, y: f.y, r: 6, max: 60, life: 1, color: "#2dd4bf", width: 4 });
          this.screenFlash("45,212,191", 0.15);
          break;
        case "laser":
          this.sparks(f.x, f.y, "#fde047", 3, 1.5);
          break;
        case "launch":
          this.rings.push({ x: f.x, y: f.y, r: 4, max: 26, life: 1, color: "#d9f99d", width: 2 });
          break;
        case "lifeLost":
          this.screenFlash("239,68,68", 0.35);
          this.shake = Math.max(this.shake, 12);
          break;
        case "extraLife":
          this.text(W / 2, H - 120, "+1 ♥", "#fb7185", 26);
          break;
        case "levelComplete":
          this.screenFlash("250,204,21", f.perfect ? 0.4 : 0.25);
          this.confetti(W / 2, 260, f.perfect ? 70 : 40);
          break;
        case "victory":
          this.confetti(W / 4, 200, 80);
          this.confetti((W * 3) / 4, 200, 80);
          break;
        case "gameOver":
          this.shake = 16;
          break;
        default:
          break;
      }
    }
  }

  // --- frame ---

  /** Draws one frame. `alpha` (0..1) interpolates between the previous and current tick. */
  render(game: TennisBreakoutGame | null, alpha: number, animate: boolean, now: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dt = this.lastFrame ? Math.min(50, now - this.lastFrame) : 16;
    this.lastFrame = now;
    const scale = this.scale;
    if (animate) this.shake = Math.max(0, this.shake - dt * 0.035);
    const sx = this.shake > 0.5 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0.5 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.courtCanvas(), 0, 0);
    ctx.setTransform(scale, 0, 0, scale, sx * scale, sy * scale);

    if (game) {
      this.drawShield(ctx, game, now);
      this.drawBricks(ctx, game, alpha, now);
      this.drawLasers(ctx, game, alpha);
      this.drawDrops(ctx, game, alpha, now);
      this.drawRacket(ctx, game, alpha, now);
      this.drawBalls(ctx, game, alpha, animate);
    }
    this.drawEffects(ctx, dt, animate);
    if (game) this.drawBanner(ctx, game, now);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      if (animate) this.flash = Math.max(0, this.flash - dt * 0.002);
    }
    ctx.globalAlpha = 1;
  }

  // --- court ---

  private courtCanvas(): HTMLCanvasElement {
    if (this.court) return this.court;
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const ctx = c.getContext("2d");
    this.court = c;
    if (!ctx) return c;
    const s = this.scale;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    // Green surround with mowing stripes.
    ctx.fillStyle = "#14532d";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)";
      ctx.fillRect(i * 80, 0, 80, H);
    }
    // Blue hard court.
    const court = ctx.createLinearGradient(0, 0, 0, H);
    court.addColorStop(0, "#1e3a8a");
    court.addColorStop(0.55, "#1d4ed8");
    court.addColorStop(1, "#1e40af");
    ctx.fillStyle = court;
    ctx.fillRect(28, 12, W - 56, H - 12);
    // Surface grain.
    const rnd = crackRng(7);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.06)";
      ctx.fillRect(28 + rnd() * (W - 56), 12 + rnd() * (H - 12), 1.5, 1.5);
    }
    // Court lines.
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 3;
    ctx.strokeRect(40, 22, W - 80, H + 10);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(120, 22); ctx.lineTo(120, H);
    ctx.moveTo(W - 120, 22); ctx.lineTo(W - 120, H);
    ctx.moveTo(120, 205); ctx.lineTo(W - 120, 205);
    ctx.moveTo(120, 455); ctx.lineTo(W - 120, 455);
    ctx.moveTo(W / 2, 205); ctx.lineTo(W / 2, 455);
    ctx.moveTo(W / 2 - 8, 22); ctx.lineTo(W / 2 + 8, 22);
    ctx.stroke();
    // The net (decoration only — the ball flies over it).
    ctx.fillStyle = "rgba(15,23,42,0.35)";
    ctx.fillRect(28, NET_Y + 3, W - 56, 6);
    ctx.strokeStyle = "rgba(226,232,240,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 30; x < W - 28; x += 7) { ctx.moveTo(x, NET_Y - 5); ctx.lineTo(x + 4, NET_Y + 3); }
    ctx.stroke();
    ctx.fillStyle = "rgba(248,250,252,0.6)";
    ctx.fillRect(28, NET_Y - 6, W - 56, 2.5);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(22, NET_Y - 9, 6, 16);
    ctx.fillRect(W - 28, NET_Y - 9, 6, 16);
    // Vignette.
    const v = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 560);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    return c;
  }

  // --- bricks ---

  private brickSprite(k: TbBrick): HTMLCanvasElement | null {
    const key = `${k.type}:${k.hp}:${k.maxHp}:${k.w}:${k.h}`;
    const cached = this.brickSprites.get(key);
    if (cached) return cached;
    const s = this.scale;
    const pad = 2;
    const c = document.createElement("canvas");
    c.width = Math.ceil((k.w + pad * 2) * s);
    c.height = Math.ceil((k.h + pad * 2) * s);
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(s, 0, 0, s, pad * s, pad * s);
    const info = TB_BRICKS[k.type];
    const damage = k.maxHp > 1 ? 1 - k.hp / k.maxHp : 0;
    const base = k.type === "steel" ? "#94a3b8" : info.color;
    const body = ctx.createLinearGradient(0, 0, 0, k.h);
    body.addColorStop(0, shade(base, 0.35 - damage * 0.3));
    body.addColorStop(0.45, shade(base, -damage * 0.35));
    body.addColorStop(1, shade(base, -0.3 - damage * 0.3));
    roundRect(ctx, 0, 0, k.w, k.h, 5);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = shade(base, -0.5);
    ctx.stroke();
    // Top highlight.
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    roundRect(ctx, 3, 2, k.w - 6, 4, 2);
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    switch (k.type) {
      case "steel":
        ctx.fillStyle = "#475569";
        for (const [x, y] of [[5, 5], [k.w - 5, 5], [5, k.h - 5], [k.w - 5, k.h - 5]]) {
          ctx.beginPath(); ctx.arc(x!, y!, 2, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.beginPath(); ctx.moveTo(12, k.h - 6); ctx.lineTo(k.w - 22, 6); ctx.stroke();
        break;
      case "bonus":
        ctx.fillStyle = "#eff6ff";
        ctx.font = "bold 14px system-ui, sans-serif";
        ctx.fillText("★", k.w / 2, k.h / 2 + 1);
        break;
      case "explosive":
        ctx.fillStyle = "#1f2937";
        ctx.beginPath(); ctx.arc(k.w / 2, k.h / 2 + 1, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(k.w / 2 + 4, k.h / 2 - 4); ctx.quadraticCurveTo(k.w / 2 + 8, k.h / 2 - 9, k.w / 2 + 11, k.h / 2 - 6); ctx.stroke();
        break;
      case "mystery":
        ctx.fillStyle = "#f0fdfa";
        ctx.font = "bold 15px system-ui, sans-serif";
        ctx.fillText("?", k.w / 2, k.h / 2 + 1);
        break;
      case "special":
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = -k.h; x < k.w; x += 10) { ctx.moveTo(x, k.h); ctx.lineTo(x + k.h, 0); ctx.moveTo(x, 0); ctx.lineTo(x + k.h, k.h); }
        ctx.stroke();
        break;
      default:
        break;
    }
    // Remaining strength as pips on multi-hit bricks.
    if (k.maxHp > 1 && k.type !== "steel") {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (let i = 0; i < k.hp; i++) {
        ctx.beginPath(); ctx.arc(k.w - 7 - i * 6, k.h - 5, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Cracks grow with the damage taken.
    if (damage > 0) {
      const rnd = crackRng(k.maxHp * 31 + k.hp * 7 + k.type.length);
      ctx.strokeStyle = "rgba(15,23,42,0.75)";
      ctx.lineWidth = 1.3;
      const cracks = Math.ceil(damage * 3);
      for (let i = 0; i < cracks; i++) {
        let x = 6 + rnd() * (k.w - 12);
        let y = rnd() < 0.5 ? 0 : k.h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rnd() - 0.5) * 14;
          y += (y < k.h / 2 ? 1 : -1) * (3 + rnd() * 4);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    this.brickSprites.set(key, c);
    return c;
  }

  private drawBricks(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, alpha: number, now: number) {
    const inv = 1 / this.scale;
    for (const k of game.bricks) {
      if (k.dead) continue;
      const x = lerp(k.px, k.x, alpha);
      const sprite = this.brickSprite(k);
      if (sprite) ctx.drawImage(sprite, x - 2, k.y - 2, sprite.width * inv, sprite.height * inv);
      if (k.type === "mystery") {
        // Shifting shimmer.
        const hue = (now / 8 + k.col * 30) % 360;
        ctx.fillStyle = `hsla(${hue},90%,65%,0.28)`;
        roundRect(ctx, x, k.y, k.w, k.h, 5);
        ctx.fill();
      } else if (k.type === "explosive" && Math.floor(now / 140 + k.id) % 2 === 0) {
        ctx.fillStyle = "#fde047";
        ctx.beginPath(); ctx.arc(x + k.w / 2 + 11, k.y + k.h / 2 - 6, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      const since = game.tick - k.hitTick;
      if (since >= 0 && since < 8) {
        ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - since / 8)})`;
        roundRect(ctx, x, k.y, k.w, k.h, 5);
        ctx.fill();
      }
    }
  }

  // --- racket, balls, drops ---

  private drawRacket(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, alpha: number, now: number) {
    const r = game.racket;
    const x = lerp(r.px, r.x, alpha);
    const y = TB_RACKET.y;
    const hw = r.w / 2;
    const since = game.tick + alpha - r.hitTick;
    const hit = since >= 0 && since < TB_RACKET.hitTicks ? 1 - since / TB_RACKET.hitTicks : 0;
    const ry = 12 * (1 - hit * 0.22);
    const e = game.effects;
    // Shadow.
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(x + 5, y + 8, hw, ry, 0, 0, Math.PI * 2); ctx.fill();
    // Handle and throat.
    const grip = ctx.createLinearGradient(x - 6, 0, x + 6, 0);
    grip.addColorStop(0, "#27272a"); grip.addColorStop(0.5, "#52525b"); grip.addColorStop(1, "#18181b");
    ctx.fillStyle = grip;
    ctx.fillRect(x - 5, y + ry + 6, 10, 34);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) { ctx.moveTo(x - 5, y + ry + 12 + i * 6); ctx.lineTo(x + 5, y + ry + 9 + i * 6); }
    ctx.stroke();
    ctx.fillStyle = "#be123c";
    ctx.beginPath();
    ctx.moveTo(x - Math.min(22, hw * 0.4), y + ry - 3);
    ctx.lineTo(x + Math.min(22, hw * 0.4), y + ry - 3);
    ctx.lineTo(x + 5, y + ry + 8);
    ctx.lineTo(x - 5, y + ry + 8);
    ctx.closePath();
    ctx.fill();
    // Glow for size bonuses.
    if (e.wide > 0 || e.small > 0) {
      ctx.strokeStyle = rgba(e.wide > 0 ? "#22c55e" : "#ef4444", 0.35 + 0.15 * Math.sin(now / 120));
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.ellipse(x, y, hw + 2, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // Strings.
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y, hw - 3, ry - 2.5, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = hit > 0 ? `rgba(236,252,203,${0.25 + hit * 0.35})` : "rgba(15,23,42,0.35)";
    ctx.fillRect(x - hw, y - ry, r.w, ry * 2);
    ctx.strokeStyle = `rgba(248,250,252,${0.65 + hit * 0.35})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let sx = x - hw + 6; sx < x + hw; sx += 7) { ctx.moveTo(sx, y - ry); ctx.lineTo(sx, y + ry); }
    for (let sy = y - ry + 4; sy < y + ry; sy += 4.5) { ctx.moveTo(x - hw, sy); ctx.lineTo(x + hw, sy); }
    ctx.stroke();
    ctx.restore();
    // Frame.
    const frame = ctx.createLinearGradient(0, y - ry, 0, y + ry);
    frame.addColorStop(0, "#fb7185"); frame.addColorStop(0.5, "#e11d48"); frame.addColorStop(1, "#881337");
    ctx.strokeStyle = frame;
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.ellipse(x, y, hw - 1, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x, y - 1, hw - 3, ry - 2, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    // Laser emitters.
    if (e.laser > 0) {
      for (const lx of [x - hw + 8, x + hw - 8]) {
        ctx.fillStyle = "#facc15";
        ctx.fillRect(lx - 3, y - ry - 6, 6, 8);
        ctx.fillStyle = `rgba(254,240,138,${0.5 + 0.5 * Math.sin(now / 60)})`;
        ctx.beginPath(); ctx.arc(lx, y - ry - 6, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  private drawBalls(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, alpha: number, animate: boolean) {
    const fire = game.effects.fire > 0;
    const seen = new Set<number>();
    for (const b of game.balls) {
      seen.add(b.id);
      const x = lerp(b.px, b.x, alpha);
      const y = lerp(b.py, b.y, alpha);
      // Trail.
      let trail = this.trails.get(b.id);
      if (!trail) { trail = []; this.trails.set(b.id, trail); }
      if (animate && !b.stuck) {
        trail.push({ x, y });
        if (trail.length > TRAIL) trail.shift();
      } else if (b.stuck) trail.length = 0;
      trail.forEach((p, i) => {
        const k = (i + 1) / (trail!.length + 1);
        ctx.fillStyle = fire ? `rgba(251,146,60,${0.45 * k})` : `rgba(217,249,157,${0.22 * k})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, b.r * (0.4 + 0.6 * k) * (fire ? 1.3 : 1), 0, Math.PI * 2); ctx.fill();
      });
      // Shadow.
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.ellipse(x + 4, y + 6, b.r, b.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
      if (fire) {
        const glow = ctx.createRadialGradient(x, y, 2, x, y, b.r * 2.6);
        glow.addColorStop(0, "rgba(254,215,170,0.9)");
        glow.addColorStop(0.5, "rgba(249,115,22,0.45)");
        glow.addColorStop(1, "rgba(239,68,68,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, b.r * 2.6, 0, Math.PI * 2); ctx.fill();
      }
      // Felt ball with a seam that spins as it travels.
      const body = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, b.r);
      body.addColorStop(0, fire ? "#fef3c7" : "#f7fee7");
      body.addColorStop(0.45, fire ? "#fb923c" : "#d9f99d");
      body.addColorStop(1, fire ? "#c2410c" : "#84cc16");
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, Math.PI * 2); ctx.fill();
      const spin = (x + y) * 0.06;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x + Math.cos(spin) * b.r * 1.1, y + Math.sin(spin) * b.r * 1.1, b.r * 0.85, spin + Math.PI * 0.65, spin + Math.PI * 1.35); ctx.stroke();
      ctx.beginPath(); ctx.arc(x - Math.cos(spin) * b.r * 1.1, y - Math.sin(spin) * b.r * 1.1, b.r * 0.85, spin - Math.PI * 0.35, spin + Math.PI * 0.35); ctx.stroke();
    }
    for (const id of this.trails.keys()) if (!seen.has(id)) this.trails.delete(id);
  }

  private drawDrops(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, alpha: number, now: number) {
    const w = TB_BONUS_RULES.dropWidth;
    const h = TB_BONUS_RULES.dropHeight;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const d of game.drops) {
      const info = TB_BONUS_INFO[d.kind];
      const x = d.x;
      const y = lerp(d.py, d.y, alpha) + Math.sin(now / 160 + d.id) * 1.5;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, w * 0.8);
      glow.addColorStop(0, rgba(info.color, 0.45));
      glow.addColorStop(1, rgba(info.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(x - w, y - w, w * 2, w * 2);
      const body = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      body.addColorStop(0, shade(info.color, 0.45));
      body.addColorStop(0.5, info.color);
      body.addColorStop(1, shade(info.color, -0.35));
      roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = info.harmful ? "#450a0a" : "rgba(255,255,255,0.8)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = info.harmful ? "#fff1f2" : "#0f172a";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.fillText(info.glyph, x, y + 0.5);
    }
  }

  private drawLasers(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, alpha: number) {
    ctx.lineCap = "round";
    for (const l of game.lasers) {
      const y = lerp(l.py, l.y, alpha);
      ctx.strokeStyle = "rgba(250,204,21,0.35)";
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(l.x, y); ctx.lineTo(l.x, y + TB_BONUS_RULES.laserLength); ctx.stroke();
      ctx.strokeStyle = "#fefce8";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(l.x, y); ctx.lineTo(l.x, y + TB_BONUS_RULES.laserLength); ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  private drawShield(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, now: number) {
    if (game.shield <= 0) return;
    const y = TB_BONUS_RULES.shieldY;
    const a = 0.55 + 0.25 * Math.sin(now / 180);
    ctx.fillStyle = `rgba(45,212,191,${a * 0.3})`;
    ctx.fillRect(0, y - 4, W, 10);
    ctx.fillStyle = `rgba(153,246,228,${a})`;
    ctx.fillRect(0, y, W, 2.5);
  }

  // --- particles & text ---

  private screenFlash(rgb: string, amount: number) {
    this.flashColor = rgb;
    this.flash = Math.max(this.flash, amount);
  }

  private add(p: Particle) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  private sparks(x: number, y: number, color: string, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      const life = 250 + Math.random() * 250;
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: 1.5 + Math.random() * 1.5, color, kind: 0, rot: 0, vr: 0 });
    }
  }

  private chunks(x: number, y: number, w: number, h: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const life = 500 + Math.random() * 400;
      this.add({
        x: x + (Math.random() - 0.5) * w, y: y + (Math.random() - 0.5) * h,
        vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3 - 0.5,
        life, max: life, size: 3 + Math.random() * 4, color: i % 3 ? color : shade(color, -0.3),
        kind: 1, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      });
    }
  }

  private confetti(x: number, y: number, n: number) {
    const colors = ["#facc15", "#22c55e", "#38bdf8", "#f472b6", "#f97316", "#a78bfa", "#d9f99d"];
    for (let i = 0; i < n; i++) {
      const life = 1200 + Math.random() * 800;
      this.add({
        x: x + (Math.random() - 0.5) * 120, y, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 8 - 2,
        life, max: life, size: 3 + Math.random() * 3, color: colors[i % colors.length]!, kind: 2,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.5,
      });
    }
  }

  private text(x: number, y: number, text: string, color: string, size: number) {
    if (this.texts.length >= MAX_TEXTS) this.texts.shift();
    this.texts.push({ x, y, text, life: 1, color, size });
  }

  private drawEffects(ctx: CanvasRenderingContext2D, dt: number, animate: boolean) {
    const k = dt / 16.67;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      if (animate) {
        p.x += p.vx * k;
        p.y += p.vy * k;
        if (p.kind === 0) { p.vx *= 0.94; p.vy *= 0.94; } else { p.vy += 0.18 * k; p.vx *= 0.99; p.rot += p.vr * k; }
        p.life -= dt;
      }
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      const a = Math.min(1, p.life / p.max * 1.5);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 0) {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.kind === 2 ? p.size / 2 : p.size * 0.66);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      if (animate) {
        r.life -= dt / 380;
        r.r += (r.max - r.r) * 0.2 * k;
      }
      if (r.life <= 0) { this.rings.splice(i, 1); continue; }
      ctx.globalAlpha = r.life;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * r.life;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]!;
      if (animate) { t.life -= dt / 900; t.y -= 0.6 * k; }
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, t.life * 2);
      ctx.font = `800 ${t.size}px system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(2,6,23,0.75)";
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawBanner(ctx: CanvasRenderingContext2D, game: TennisBreakoutGame, now: number) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (game.banner) {
      const left = (game.banner.until - game.tick) / 30;
      ctx.globalAlpha = Math.max(0, Math.min(1, left));
      ctx.font = "900 40px system-ui, sans-serif";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(2,6,23,0.7)";
      ctx.strokeText(game.banner.text, W / 2, 395);
      ctx.fillStyle = "#fefce8";
      ctx.fillText(game.banner.text, W / 2, 395);
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeText(game.banner.sub, W / 2, 432);
      ctx.fillStyle = "#d9f99d";
      ctx.fillText(game.banner.sub, W / 2, 432);
      ctx.globalAlpha = 1;
    }
    if (game.phase === "ready") {
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(now / 260);
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText("Space · клік · «Подача» — запустити м'яч", W / 2, TB_RACKET.y - TB_BALL.radius * 2 - 34);
      ctx.globalAlpha = 1;
    }
    if (game.phase === "levelComplete" || game.over) {
      ctx.fillStyle = "rgba(2,6,23,0.35)";
      ctx.fillRect(0, 0, W, H);
    }
  }
}

/** Logical play-field size, for layout code. */
export const FIELD = { width: W, height: H } as const;
