/**
 * Canvas 2D renderer for Space Shooter. It only reads the engine state (never changes it):
 * positions are interpolated between the last two simulation ticks, so the picture is smooth on
 * any refresh rate while the game logic runs at a fixed 60 Hz. Particles, stars and screen shake
 * are purely visual and live here, in fixed-size pools.
 */
import {
  SPACE_BEAM,
  SPACE_BOSSES,
  SPACE_ENEMIES,
  SPACE_HEIGHT,
  SPACE_WEAPONS,
  SPACE_WEAPON_INFO,
  SPACE_WIDTH,
  type SpaceFx,
  type SpaceShooterGame,
} from "@pkg/shared";
import { SpriteCache, type Sprite } from "./sprites.js";

export type RenderQuality = "high" | "low";

const W = SPACE_WIDTH;
const H = SPACE_HEIGHT;

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string; kind: 0 | 1 | 2; // spark, debris, smoke
}
interface Ring { x: number; y: number; r: number; max: number; life: number; color: string; width: number }
interface FloatText { x: number; y: number; text: string; life: number; color: string; size: number }
interface Star { x: number; y: number; z: number; tw: number }

const MAX_PARTICLES = { high: 420, low: 140 } as const;
const MAX_STARS = { high: 280, low: 130 } as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class SpaceRenderer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly sprites = new SpriteCache();
  private quality: RenderQuality = "high";
  private cssW = W;
  private cssH = H;
  private dpr = 1;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  private stars: Star[] = [];
  private nebula: HTMLCanvasElement | null = null;
  private scroll = 0;
  private shake = 0;
  private flash = 0;
  private flashColor = "255,255,255";
  private lastFrame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.makeStars();
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  setQuality(q: RenderQuality) {
    if (q === this.quality) return;
    this.quality = q;
    this.makeStars();
    if (this.particles.length > MAX_PARTICLES[q]) this.particles.length = MAX_PARTICLES[q];
    this.resize(this.cssW, this.cssH, window.devicePixelRatio || 1);
  }

  resize(cssW: number, cssH: number, devicePixelRatio: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = Math.min(this.quality === "high" ? 2 : 1, devicePixelRatio);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
  }

  /** Spawns particles/rings/texts for engine effects. */
  consume(fx: readonly SpaceFx[]) {
    for (const f of fx) {
      switch (f.type) {
        case "explosion":
          this.explode(f.x, f.y, f.size, f.color);
          break;
        case "hit":
          this.sparks(f.x, f.y, f.color, 4, 2.5);
          break;
        case "playerHit":
          this.sparks(f.x, f.y, "#f87171", 14, 4);
          this.shake = Math.max(this.shake, 8);
          this.screenFlash("239,68,68", 0.35);
          break;
        case "shieldHit":
          this.rings.push({ x: f.x, y: f.y, r: 6, max: 26, life: 1, color: "#22d3ee", width: 2 });
          break;
        case "lifeLost":
          this.explode(f.x, f.y, 40, "#38bdf8");
          this.shake = Math.max(this.shake, 14);
          break;
        case "gameOver":
          this.explode(f.x, f.y, 60, "#38bdf8");
          this.explode(f.x, f.y, 40, "#facc15");
          this.shake = 20;
          break;
        case "pickup":
          this.rings.push({ x: f.x, y: f.y, r: 8, max: 40, life: 1, color: "#e0f2fe", width: 3 });
          this.sparks(f.x, f.y, "#e0f2fe", 10, 3);
          break;
        case "points":
          if (this.texts.length < 40) {
            this.texts.push({
              x: f.x, y: f.y, text: `${f.crit ? "CRIT " : ""}+${f.value}`, life: 1,
              color: f.crit ? "#fb7185" : f.value >= 1000 ? "#facc15" : "#e2e8f0", size: f.value >= 1000 ? 22 : f.crit ? 14 : 12,
            });
          }
          break;
        case "bomb":
          this.rings.push({ x: W / 2, y: H / 2, r: 10, max: 700, life: 1, color: "#fca5a5", width: 10 });
          this.screenFlash("255,255,255", 0.8);
          this.shake = 18;
          break;
        case "bossDefeated":
          for (let i = 0; i < 5; i++) this.explode(f.x + (i - 2) * 22, f.y + ((i * 37) % 30) - 15, 50, i % 2 ? "#facc15" : "#f97316");
          this.screenFlash("250,204,21", 0.6);
          this.shake = 22;
          break;
        case "bossSpawn":
          this.shake = 10;
          break;
        case "bossPhase":
          this.screenFlash("239,68,68", 0.25);
          break;
        case "levelUp":
          this.screenFlash("168,85,247", 0.3);
          break;
        default:
          break;
      }
    }
  }

  /** Draws one frame. `alpha` (0..1) interpolates between the previous and current tick. */
  render(game: SpaceShooterGame | null, alpha: number, animate: boolean, now: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dt = this.lastFrame ? Math.min(50, now - this.lastFrame) : 16;
    this.lastFrame = now;
    const scale = (this.cssW / W) * this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    if (animate) {
      this.scroll += dt * 0.02;
      this.shake = Math.max(0, this.shake - dt * 0.04);
    }
    const sx = this.shake > 0.5 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0.5 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.setTransform(scale, 0, 0, scale, sx * scale, sy * scale);

    this.drawBackground(ctx, dt, animate, game);
    if (game) {
      this.drawHazards(ctx, game);
      this.drawPickups(ctx, game, alpha, now);
      this.drawAsteroids(ctx, game, alpha);
      this.drawEnemies(ctx, game, alpha);
      this.drawBoss(ctx, game, alpha, now);
      this.drawEnemyBullets(ctx, game, alpha);
      this.drawBullets(ctx, game, alpha);
      if (!game.over) this.drawPlayer(ctx, game, alpha, now);
    }
    this.drawEffects(ctx, dt, animate);
    if (game) this.drawBanner(ctx, game);

    if (this.flash > 0) {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      if (animate) this.flash = Math.max(0, this.flash - dt * 0.0025);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // --- background ---

  private makeStars() {
    const n = MAX_STARS[this.quality];
    this.stars = Array.from({ length: n }, (_, i) => ({
      x: Math.random() * W,
      y: Math.random() * H,
      z: i < n * 0.55 ? 0.25 : i < n * 0.85 ? 0.6 : 1,
      tw: Math.random() * Math.PI * 2,
    }));
  }

  private makeNebula(): HTMLCanvasElement | null {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H * 2;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const blobs: [number, number, number, string][] = [
      [90, 200, 220, "rgba(124, 58, 237, 0.20)"], [380, 520, 260, "rgba(14, 165, 233, 0.14)"],
      [160, 900, 240, "rgba(236, 72, 153, 0.13)"], [400, 1180, 230, "rgba(124, 58, 237, 0.16)"],
      [60, 1320, 200, "rgba(34, 211, 238, 0.10)"], [300, 60, 210, "rgba(14, 165, 233, 0.11)"],
      [260, 760, 230, "rgba(124, 58, 237, 0.12)"],
    ];
    for (const [bx, y, r, color] of blobs) {
      const x = (bx * W) / 480; // blob positions were laid out for a 480-wide field
      // Draw each blob twice (offset by the tile height) so the tile wraps seamlessly.
      for (const oy of [0, -H * 2, H * 2]) {
        const g = ctx.createRadialGradient(x, y + oy, 0, x, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H * 2);
      }
    }
    return c;
  }

  private drawBackground(ctx: CanvasRenderingContext2D, dt: number, animate: boolean, game: SpaceShooterGame | null) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#02030c");
    g.addColorStop(1, "#070b1f");
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    if (this.quality === "high") {
      this.nebula ??= this.makeNebula();
      if (this.nebula) {
        const off = (this.scroll * 0.25) % (H * 2);
        ctx.drawImage(this.nebula, 0, off - H * 2, W, H * 2);
        ctx.drawImage(this.nebula, 0, off, W, H * 2);
      }
    }

    // Parallax stars: faster when the ship flies forward.
    const boost = game && !game.over ? 1 + Math.max(0, -game.player.vy) * 0.08 : 1;
    ctx.fillStyle = "#fff";
    for (const s of this.stars) {
      if (animate) {
        s.y += dt * 0.06 * s.z * s.z * 2.2 * boost;
        s.tw += dt * 0.004;
        if (s.y > H) { s.y -= H; s.x = Math.random() * W; }
      }
      const a = s.z === 1 ? 0.95 : s.z === 0.6 ? 0.6 : 0.35 + Math.sin(s.tw) * 0.15;
      ctx.globalAlpha = a;
      const size = s.z === 1 ? 1.8 : s.z === 0.6 ? 1.2 : 0.8;
      if (s.z === 1 && boost > 1.2) ctx.fillRect(s.x, s.y - size * 2, size * 0.8, size * 4);
      else ctx.fillRect(s.x, s.y, size, size);
    }
    ctx.globalAlpha = 1;
  }

  // --- helpers ---

  private blit(ctx: CanvasRenderingContext2D, s: Sprite | null, x: number, y: number, rot = 0, scale = 1) {
    if (!s) return;
    const w = s.w * scale;
    const h = s.h * scale;
    if (rot === 0) {
      ctx.drawImage(s.canvas, x - w / 2, y - h / 2, w, h);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(s.canvas, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  /** The sprite again, additively, to make it flash white-hot when hit. */
  private flashOver(ctx: CanvasRenderingContext2D, s: Sprite | null, x: number, y: number, amount: number, rot = 0) {
    if (!s || amount <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, amount);
    this.blit(ctx, s, x, y, rot);
    ctx.restore();
  }

  private glow(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, alpha = 1) {
    const s = this.sprites.glow(color, 32);
    if (!s) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(s.canvas, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // --- world ---

  private drawHazards(ctx: CanvasRenderingContext2D, game: SpaceShooterGame) {
    for (const h of game.hazards) {
      const warning = h.age < h.warn;
      const t = h.age / Math.max(1, warning ? h.warn : h.life);
      if (h.kind === "column") {
        if (warning) {
          ctx.fillStyle = `rgba(239, 68, 68, ${0.08 + 0.12 * Math.abs(Math.sin(h.age * 0.3))})`;
          ctx.fillRect(h.x - h.r, 0, h.r * 2, H);
          ctx.strokeStyle = "rgba(248, 113, 113, 0.7)";
          ctx.setLineDash([8, 8]);
          ctx.lineWidth = 1.5;
          ctx.strokeRect(h.x - h.r, -2, h.r * 2, H + 4);
          ctx.setLineDash([]);
        } else {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const w = h.r * (1 - t * 0.5);
          const g = ctx.createLinearGradient(h.x - w, 0, h.x + w, 0);
          g.addColorStop(0, "rgba(239,68,68,0)");
          g.addColorStop(0.35, "rgba(248,113,113,0.8)");
          g.addColorStop(0.5, "rgba(255,255,255,0.95)");
          g.addColorStop(0.65, "rgba(248,113,113,0.8)");
          g.addColorStop(1, "rgba(239,68,68,0)");
          ctx.fillStyle = g;
          ctx.fillRect(h.x - w, 0, w * 2, H);
          ctx.restore();
        }
      } else {
        const pulse = 1 + Math.sin(h.age * 0.25) * 0.06;
        const fade = Math.min(1, (h.warn + h.life - h.age) / 30);
        const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r * pulse);
        g.addColorStop(0, `rgba(190, 242, 100, ${0.55 * fade})`);
        g.addColorStop(0.7, `rgba(101, 163, 13, ${0.35 * fade})`);
        g.addColorStop(1, "rgba(54, 83, 20, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(217, 249, 157, ${0.6 * fade})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number, now: number) {
    for (const k of game.pickups) {
      const x = lerp(k.px, k.x, alpha);
      const y = lerp(k.py, k.y, alpha);
      const bob = Math.sin(now * 0.006 + k.id) * 2;
      const scale = 0.9 + Math.sin(now * 0.008 + k.id) * 0.08;
      this.blit(ctx, this.sprites.bonus(k.type), x, y + bob, 0, scale);
      if (k.weapon) {
        ctx.fillStyle = SPACE_WEAPON_INFO[k.weapon].color;
        ctx.font = "bold 8px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(SPACE_WEAPON_INFO[k.weapon].title.split(" ")[0]!.toUpperCase(), x, y + bob + 22);
      }
    }
  }

  private drawAsteroids(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number) {
    for (const a of game.asteroids) {
      const x = lerp(a.px, a.x, alpha);
      const y = lerp(a.py, a.y, alpha);
      const rot = a.rot + a.spin * alpha;
      const s = this.sprites.asteroid(a.type, a.variant);
      if (a.type === "explosive") this.glow(ctx, "#f97316", x, y, a.r * 1.6, 0.25 + 0.15 * Math.sin(a.rot * 8));
      this.blit(ctx, s, x, y, rot);
      this.flashOver(ctx, s, x, y, a.flash / 6, rot);
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number) {
    for (const e of game.enemies) {
      const x = lerp(e.px, e.x, alpha);
      const y = lerp(e.py, e.y, alpha);
      const s = this.sprites.enemy(e.type);
      // Engine glow (enemies fly downwards).
      if (e.type !== "alien" && e.type !== "spitter") {
        this.glow(ctx, SPACE_ENEMIES[e.type].radius > 20 ? "#fb923c" : "#f472b6", x, y - e.r * 0.9, e.r * 0.6, 0.6);
      }
      const tilt = e.type === "interceptor" ? Math.max(-0.5, Math.min(0.5, -e.vx * 0.12)) : 0;
      this.blit(ctx, s, x, y, tilt);
      this.flashOver(ctx, s, x, y, e.flash / 5, tilt);
      if (e.maxHp >= 8 && e.hp < e.maxHp) this.hpBar(ctx, x, y - e.r - 8, e.r * 1.6, e.hp / e.maxHp, "#fb923c");
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number, now: number) {
    const b = game.boss;
    if (!b) return;
    const x = lerp(b.px, b.x, alpha);
    const y = lerp(b.py, b.y, alpha);
    const info = SPACE_BOSSES[b.type];
    const rage = b.phase === 3;
    this.glow(ctx, info.color, x, y, b.r * (1.5 + Math.sin(now * 0.004) * 0.08), rage ? 0.5 : 0.3);
    const s = this.sprites.boss(b.type);
    const wobble = b.type === "monster" ? Math.sin(now * 0.003) * 0.06 : 0;
    this.blit(ctx, s, x, y, wobble);
    this.flashOver(ctx, s, x, y, b.flash / 4 * 0.7, wobble);

    // Live parts: the monster's eye follows the ship, lights and cores pulse.
    const p = game.player;
    switch (b.type) {
      case "monster": {
        const dx = p.x - x;
        const dy = p.y - y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        ctx.beginPath();
        ctx.arc(x + (dx / len) * 7, y + (dy / len) * 5, 7, 0, Math.PI * 2);
        ctx.fillStyle = rage ? "#dc2626" : "#7c2d12";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + (dx / len) * 8, y + (dy / len) * 6, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#020617";
        ctx.fill();
        break;
      }
      case "mothership":
        for (let i = 0; i < 10; i++) {
          const a = now * 0.002 + (i / 10) * Math.PI * 2;
          const lx = x + Math.cos(a) * 60;
          const ly = y + 6 + Math.sin(a) * 18;
          if (Math.sin(a) < -0.2) continue;
          this.glow(ctx, i % 2 ? "#38bdf8" : "#f0abfc", lx, ly, 6, 0.9);
        }
        break;
      case "overlord":
        this.glow(ctx, rage ? "#ef4444" : "#fde047", x, y + 4, 16 + Math.sin(now * 0.01) * 4, 1);
        break;
      default:
        for (const s2 of [-1, 1]) this.glow(ctx, info.color, x + s2 * b.r * 0.35, y - b.r * 0.85, 10 + Math.random() * 4, 0.8);
        break;
    }
    if (b.entering) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(now * 0.02);
      ctx.strokeStyle = info.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, b.r + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private hpBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, ratio: number, color: string) {
    ctx.fillStyle = "rgba(15,23,42,0.8)";
    ctx.fillRect(x - w / 2, y, w, 3);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, ratio), 3);
  }

  private drawEnemyBullets(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of game.enemyBullets) {
      const x = lerp(b.px, b.x, alpha);
      const y = lerp(b.py, b.y, alpha);
      switch (b.kind) {
        case "orb": this.glow(ctx, "#f43f5e", x, y, b.r * 2.6); break;
        case "big": this.glow(ctx, "#fb923c", x, y, b.r * 2.4); break;
        case "acid": this.glow(ctx, "#a3e635", x, y, b.r * 2.4); break;
        case "needle": {
          ctx.strokeStyle = "#f0abfc";
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x - b.vx * 2, y - b.vy * 2);
          ctx.lineTo(x, y);
          ctx.stroke();
          this.glow(ctx, "#e879f9", x, y, 8, 0.8);
          break;
        }
      }
    }
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of game.bullets) {
      const x = lerp(b.px, b.x, alpha);
      const y = lerp(b.py, b.y, alpha);
      const color = SPACE_WEAPON_INFO[b.weapon].color;
      switch (b.weapon) {
        case "plasma":
          this.glow(ctx, color, x, y, b.r * 3);
          this.glow(ctx, "#ffffff", x, y, b.r * 1.2);
          break;
        case "missile": {
          ctx.strokeStyle = "rgba(251, 146, 60, 0.45)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x - b.vx * 3, y - b.vy * 3);
          ctx.lineTo(x, y);
          ctx.stroke();
          this.glow(ctx, color, x, y, 9);
          ctx.fillStyle = "#fff7ed";
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
          break;
        }
        case "spread":
          this.glow(ctx, color, x, y, 7);
          break;
        default: {
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x - b.vx * 0.9, y - b.vy * 0.9);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          if (this.quality === "high") this.glow(ctx, color, x, y - 4, 9, 0.5);
        }
      }
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, game: SpaceShooterGame, alpha: number, now: number) {
    const p = game.player;
    const x = lerp(p.px, p.x, alpha);
    const y = lerp(p.py, p.y, alpha);
    const owned = SPACE_WEAPONS.filter((w) => p.weapons[w] > 0).length;
    const tier = owned >= 4 ? 2 : owned >= 2 ? 1 : 0;
    const blink = p.invuln > 0 && Math.floor(now / 80) % 2 === 0;

    // Beam.
    if (p.beamOn || p.beamCharge > 0) {
      const level = p.weapons.beam;
      const halfW = SPACE_BEAM.halfWidth + 4 * (level - 1);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (p.beamOn) {
        const w = halfW * (0.85 + Math.random() * 0.3);
        const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
        g.addColorStop(0, "rgba(244,114,182,0)");
        g.addColorStop(0.3, "rgba(244,114,182,0.75)");
        g.addColorStop(0.5, "rgba(255,255,255,1)");
        g.addColorStop(0.7, "rgba(244,114,182,0.75)");
        g.addColorStop(1, "rgba(244,114,182,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - w, 0, w * 2, y - 16);
        this.glow(ctx, "#f472b6", x, y - 20, 22);
      } else {
        const charge = p.beamCharge / SPACE_WEAPON_INFO.beam.cooldown[Math.max(0, level - 1)]!;
        this.glow(ctx, "#f472b6", x, y - 22, 6 + charge * 14, 0.5 + charge * 0.5);
      }
      ctx.restore();
    }

    if (!blink) {
      // Engine flames: longer when flying forward, flickering.
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const thrust = 1 + Math.max(0, -p.vy) * 0.25 + (p.speedTicks > 0 ? 0.5 : 0);
      for (const ox of tier >= 1 ? [-6, 6] : [0]) {
        const len = (12 + Math.random() * 6) * thrust;
        const g = ctx.createLinearGradient(0, y + 18, 0, y + 18 + len);
        g.addColorStop(0, "rgba(255,255,255,0.95)");
        g.addColorStop(0.3, "rgba(56,189,248,0.85)");
        g.addColorStop(1, "rgba(99,102,241,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + ox - 4, y + 18);
        ctx.lineTo(x + ox + 4, y + 18);
        ctx.lineTo(x + ox, y + 18 + len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      const tilt = Math.max(-0.25, Math.min(0.25, p.vx * 0.045));
      const s = this.sprites.player(tier);
      this.blit(ctx, s, x, y, tilt);
      if (p.hitFlash < 10) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (10 - p.hitFlash) / 10;
        this.glow(ctx, "#ef4444", x, y, 30);
        ctx.restore();
      }
    }
    if (p.shieldTicks > 0) {
      const fading = p.shieldTicks < 90 && Math.floor(now / 120) % 2 === 0;
      if (!fading) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const r = 30 + Math.sin(now * 0.01) * 1.5;
        const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r);
        g.addColorStop(0, "rgba(34,211,238,0)");
        g.addColorStop(0.85, "rgba(34,211,238,0.35)");
        g.addColorStop(1, "rgba(165,243,252,0.8)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // --- effects ---

  private screenFlash(rgb: string, amount: number) {
    this.flashColor = rgb;
    this.flash = Math.max(this.flash, amount);
  }

  private addParticle(p: Particle) {
    if (this.particles.length >= MAX_PARTICLES[this.quality]) this.particles.shift();
    this.particles.push(p);
  }

  private sparks(x: number, y: number, color: string, n: number, speed: number) {
    const count = this.quality === "high" ? n : Math.ceil(n / 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random());
      this.addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, max: 250 + Math.random() * 200, size: 1.6, color, kind: 0 });
    }
  }

  private explode(x: number, y: number, size: number, color: string) {
    const n = Math.min(40, Math.round(size * (this.quality === "high" ? 1.1 : 0.45)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.8 + Math.random() * 2.6) * (0.6 + size / 40);
      const kind = i % 5 === 0 ? 1 : i % 3 === 0 ? 2 : 0;
      this.addParticle({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, max: kind === 2 ? 700 : 400 + Math.random() * 400,
        size: kind === 1 ? 2.5 + Math.random() * 2.5 : kind === 2 ? 6 + Math.random() * 8 : 1.5 + Math.random() * 1.5,
        color: kind === 1 ? "#78716c" : i % 2 ? color : "#fde68a", kind: kind as 0 | 1 | 2,
      });
    }
    this.rings.push({ x, y, r: size * 0.3, max: size * 2.2, life: 1, color, width: 3 });
    if (size > 30) this.shake = Math.max(this.shake, size / 6);
  }

  private drawEffects(ctx: CanvasRenderingContext2D, dt: number, animate: boolean) {
    const step = animate ? dt / 16.67 : 0;
    ctx.save();
    // Smoke first (normal blending), then sparks and debris glowing on top.
    for (const p of this.particles) {
      if (step) {
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.vx *= 1 - 0.03 * step;
        p.vy *= 1 - 0.03 * step;
        p.life -= dt / p.max;
      }
      if (p.kind !== 2 || p.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, p.life) * 0.35;
      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      if (p.kind === 2 || p.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const r of this.rings) {
      if (step) {
        r.r += (r.max - r.r) * 0.12 * step;
        r.life -= dt / 450;
      }
      if (r.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * r.life;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    ctx.restore();

    ctx.save();
    ctx.textAlign = "center";
    for (const t of this.texts) {
      if (step) {
        t.y -= 0.5 * step;
        t.life -= dt / 900;
      }
      if (t.life <= 0) continue;
      ctx.globalAlpha = Math.min(1, t.life * 1.5);
      ctx.font = `800 ${t.size}px system-ui, sans-serif`;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    ctx.restore();
  }

  private drawBanner(ctx: CanvasRenderingContext2D, game: SpaceShooterGame) {
    const b = game.banner;
    if (!b) return;
    const left = b.until - game.tick;
    const fade = Math.min(1, left / 20);
    const colors: Record<typeof b.kind, string> = {
      wave: "#38bdf8", cleared: "#4ade80", boss: "#f87171", victory: "#facc15", level: "#c084fc", life: "#fb7185", info: "#e2e8f0",
    };
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.textAlign = "center";
    ctx.shadowColor = colors[b.kind];
    ctx.shadowBlur = this.quality === "high" ? 16 : 0;
    ctx.fillStyle = colors[b.kind];
    ctx.font = `900 ${b.kind === "info" ? 22 : 34}px system-ui, sans-serif`;
    const y = b.kind === "info" ? H * 0.62 : H * 0.4;
    ctx.fillText(b.text.toUpperCase(), W / 2, y);
    if (b.sub) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 15px system-ui, sans-serif";
      ctx.fillText(b.sub, W / 2, y + 26);
    }
    ctx.restore();
  }
}
