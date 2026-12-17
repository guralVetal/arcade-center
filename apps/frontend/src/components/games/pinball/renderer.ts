/**
 * Canvas renderer of the Pinball table (neon arcade look).
 *
 * The table is drawn in its own 600 × 900 coordinate system, scaled uniformly into the canvas
 * (letter-boxed, never stretched), so physics coordinates are never distorted on any screen. The
 * static parts (playfield, walls, guides, ramp tracks) are pre-rendered once per resize into
 * offscreen layers; every frame only draws moving things, interpolated between physics ticks.
 * Particles and pop-ups come from the engine's `fx` queue and live in small capped pools.
 * Rendering uses `Math.sin/cos` freely — it never feeds back into the deterministic simulation.
 */
import {
  PB_BASE,
  PB_BUMPERS,
  PB_FLIPPER,
  PB_HEIGHT,
  PB_PLUNGER,
  PB_SLING_LEFT,
  PB_SLING_RIGHT,
  PB_WIDTH,
  type PbFx,
  type PbTableDef,
  type PinballGame,
} from "@pkg/shared";

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; color: string; size: number;
}

interface Popup {
  x: number; y: number; text: string; color: string; born: number; big: boolean;
}

const MAX_PARTICLES = 260;
const MAX_POPUPS = 24;
const TRAIL = 7;

const fmt = (n: number) => n.toLocaleString("uk-UA");

export class PinballRenderer {
  private ctx: CanvasRenderingContext2D | null;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private base: HTMLCanvasElement | null = null;
  private top: HTMLCanvasElement | null = null;
  private layerTable: PbTableDef | null = null;
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private trail: { x: number; y: number }[] = [];
  private shakeUntil = 0;
  private flash: { color: string; until: number } | null = null;
  private comboText: { text: string; until: number } | null = null;
  private lastTs = 0;
  private readonly reduceMotion: boolean;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d");
    this.reduceMotion = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  resize(width: number, height: number, dpr: number) {
    this.dpr = Math.min(dpr, 2);
    this.canvas.width = Math.max(1, Math.round(width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(height * this.dpr));
    this.scale = Math.min(width / PB_WIDTH, height / PB_HEIGHT);
    this.ox = (width - PB_WIDTH * this.scale) / 2;
    this.oy = (height - PB_HEIGHT * this.scale) / 2;
    this.layerTable = null; // rebuild static layers at the new resolution
  }

  /** Field coordinates of a client point (for tests / pointer helpers). */
  toField(px: number, py: number) {
    return { x: (px - this.ox) / this.scale, y: (py - this.oy) / this.scale };
  }

  consume(fx: readonly PbFx[], now = performance.now()) {
    for (const f of fx) {
      switch (f.type) {
        case "bumper":
          this.burst(f.x, f.y, f.scored ? 10 : 4, PB_BUMPERS[f.kind].color, 160);
          break;
        case "explosion":
          this.burst(f.x, f.y, 46, "#fb923c", 420);
          this.burst(f.x, f.y, 20, "#fde047", 260);
          this.shakeUntil = now + 260;
          this.flash = { color: "rgba(251, 146, 60, 0.25)", until: now + 160 };
          break;
        case "sling": this.burst(f.x, f.y, 8, "#f0abfc", 200); break;
        case "flipperHit": if (f.speed > 700) this.burst(f.x, f.y + 6, 5, "#e0f2fe", 140); break;
        case "target": this.burst(f.x, f.y, 8, f.kind === "special" ? "#fde047" : "#4ade80", 180); break;
        case "rollover": this.burst(f.x, f.y, 5, "#22d3ee", 90); break;
        case "points":
          this.popup(f.x, f.y, `+${fmt(f.value)}`, f.value >= 2000 ? "#fde047" : "#f8fafc", f.value >= 2000, now);
          break;
        case "combo":
          this.comboText = { text: `${f.label} ×${f.multiplier}`, until: now + 1100 };
          break;
        case "rampComplete": this.flash = { color: "rgba(34, 211, 238, 0.12)", until: now + 200 }; break;
        case "missionComplete": case "extraBall": case "frenzy":
          this.flash = { color: "rgba(250, 204, 21, 0.18)", until: now + 260 };
          this.burst(300, 520, 40, "#fde047", 380);
          break;
        case "ballLost": this.flash = { color: "rgba(239, 68, 68, 0.22)", until: now + 300 }; this.trail = []; break;
        case "launch": this.trail = []; break;
        default: break;
      }
    }
  }

  render(game: PinballGame | null, table: PbTableDef, alpha: number, animate: boolean, ts: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dt = this.lastTs ? Math.min(0.05, (ts - this.lastTs) / 1000) : 0;
    this.lastTs = ts;
    if (this.layerTable !== table) this.buildLayers(table);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    let sx = 0;
    let sy = 0;
    if (animate && !this.reduceMotion && ts < this.shakeUntil) {
      sx = (Math.random() - 0.5) * 6;
      sy = (Math.random() - 0.5) * 6;
    }
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * (this.ox + sx), this.dpr * (this.oy + sy));
    if (this.base) ctx.drawImage(this.base, 0, 0, PB_WIDTH, PB_HEIGHT);

    const tick = game?.tick ?? 0;
    const pulse = 0.5 + 0.5 * Math.sin(ts / 180);
    if (game) {
      this.drawRollovers(ctx, game, pulse);
      this.drawTargets(ctx, game, tick, pulse);
      this.drawBumpers(ctx, game, alpha, tick);
      this.drawSlings(ctx, game, tick);
      this.drawFlippers(ctx, game, alpha, table);
      this.drawPlunger(ctx, game);
    } else {
      this.drawIdle(ctx, table);
    }
    const onRamp = !!game?.onRamp;
    if (game && !onRamp) this.drawBall(ctx, game, alpha, false);
    if (this.top) ctx.drawImage(this.top, 0, 0, PB_WIDTH, PB_HEIGHT);
    if (game && onRamp) this.drawBall(ctx, game, alpha, true);

    if (animate) this.stepParticles(dt);
    this.drawParticles(ctx);
    this.drawPopups(ctx, ts);
    if (game) this.drawBanner(ctx, game, ts);
    if (this.comboText && ts < this.comboText.until) {
      const k = (this.comboText.until - ts) / 1100;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = "900 34px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fde047";
      ctx.shadowColor = "#f97316";
      ctx.shadowBlur = 18;
      ctx.fillText(this.comboText.text, 280, 430 - (1 - k) * 30);
      ctx.restore();
    }
    if (this.flash && ts < this.flash.until) {
      ctx.fillStyle = this.flash.color;
      ctx.fillRect(0, 0, PB_WIDTH, PB_HEIGHT);
    }
  }

  // --- static layers ------------------------------------------------------------------------------

  private layer(): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    const k = this.scale * this.dpr;
    c.width = Math.max(1, Math.round(PB_WIDTH * k));
    c.height = Math.max(1, Math.round(PB_HEIGHT * k));
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return [c, ctx];
  }

  private buildLayers(table: PbTableDef) {
    this.layerTable = table;
    const th = table.theme;
    const base = this.layer();
    if (base) {
      const [c, ctx] = base;
      const g = ctx.createLinearGradient(0, 0, 0, PB_HEIGHT);
      g.addColorStop(0, th.bg2);
      g.addColorStop(1, th.bg);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(20, PB_HEIGHT);
      ctx.lineTo(20, 300);
      ctx.arc(300, 300, 280, Math.PI, 0);
      ctx.lineTo(580, PB_HEIGHT);
      ctx.closePath();
      ctx.fill();
      // Faint grid for depth.
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = "rgba(255,255,255,0.035)";
      ctx.lineWidth = 1;
      for (let x = 20; x < 580; x += 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, PB_HEIGHT); ctx.stroke(); }
      for (let y = 20; y < PB_HEIGHT; y += 30) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(600, y); ctx.stroke(); }
      // Table name watermark.
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.font = "900 46px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(table.name.toUpperCase(), 280, 600);
      ctx.font = "60px system-ui, sans-serif";
      ctx.fillText(th.emoji, 280, 540);
      ctx.restore();
      // Shooter lane floor + drain apron.
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(540, 330, 40, PB_HEIGHT - 330);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.beginPath();
      ctx.moveTo(52, 720); ctx.lineTo(191, 774); ctx.lineTo(191, PB_HEIGHT); ctx.lineTo(20, PB_HEIGHT); ctx.lineTo(20, 720);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(508, 720); ctx.lineTo(369, 774); ctx.lineTo(369, PB_HEIGHT); ctx.lineTo(540, PB_HEIGHT); ctx.lineTo(540, 720);
      ctx.closePath();
      ctx.fill();
      // Walls with a neon glow.
      ctx.lineCap = "round";
      ctx.strokeStyle = th.wall;
      ctx.shadowColor = th.wall;
      ctx.shadowBlur = 10;
      for (const w of PB_BASE.walls) {
        ctx.lineWidth = Math.max(3, (w.r ?? 0) * 2);
        ctx.globalAlpha = w.solidNormal ? 0.5 : 1;
        ctx.beginPath();
        ctx.moveTo(w.a.x, w.a.y);
        ctx.lineTo(w.b.x, w.b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const p of table.posts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = th.accent2;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      // Lane arrows into the ramp mouths.
      ctx.fillStyle = th.ramp;
      ctx.globalAlpha = 0.35;
      for (const r of PB_BASE.ramps) {
        const [a, b] = r.path;
        const ang = Math.atan2(b!.y - a!.y, b!.x - a!.x);
        ctx.save();
        ctx.translate(a!.x - Math.cos(ang) * 45, a!.y - Math.sin(ang) * 45);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(12, 0); ctx.lineTo(-8, -10); ctx.lineTo(-8, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      this.base = c;
    }

    // Ramps: elevated translucent tracks drawn above the playfield (and the ball when it is on them).
    const top = this.layer();
    if (top) {
      const [c, ctx] = top;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const r of PB_BASE.ramps) {
        const path = r.path;
        const trace = () => {
          ctx.beginPath();
          ctx.moveTo(path[0]!.x, path[0]!.y);
          for (const p of path.slice(1)) ctx.lineTo(p.x, p.y);
        };
        ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
        ctx.lineWidth = 30;
        trace();
        ctx.stroke();
        ctx.strokeStyle = th.ramp;
        ctx.globalAlpha = 0.18;
        ctx.lineWidth = 26;
        trace();
        ctx.stroke();
        ctx.globalAlpha = 0.9;
        ctx.shadowColor = th.ramp;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        for (const off of [-12, 12]) {
          ctx.save();
          ctx.beginPath();
          // Rails: the centre line offset sideways per segment.
          for (let i = 0; i < path.length; i++) {
            const a = path[Math.max(0, i - 1)]!;
            const b = path[Math.min(path.length - 1, i + 1)]!;
            const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const nx = -(b.y - a.y) / l;
            const ny = (b.x - a.x) / l;
            const px = path[i]!.x + nx * off;
            const py = path[i]!.y + ny * off;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(248,250,252,0.75)";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        const label = path[2]!;
        ctx.fillText(r.side === "left" ? "◀ RAMP" : "RAMP ▶", label.x + (r.side === "left" ? 8 : -8), label.y + 30);
      }
      this.top = c;
    }
  }

  // --- dynamic objects ------------------------------------------------------------------------------

  private drawRollovers(ctx: CanvasRenderingContext2D, game: PinballGame, pulse: number) {
    for (const r of game.rollovers) {
      const recent = game.tick - r.hitTick < 20;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 7, 0, Math.PI * 2);
      const on = r.lit || recent;
      ctx.fillStyle = on ? "#22d3ee" : "rgba(34, 211, 238, 0.15)";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = on ? 12 + pulse * 6 : 0;
      ctx.fill();
      ctx.shadowBlur = 0;
      if (r.kind === "outlane" || r.kind === "inlane") {
        ctx.fillStyle = "rgba(248,250,252,0.5)";
        ctx.font = "700 8px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(r.kind === "inlane" ? "IN" : "OUT", r.x, r.y + 20);
      }
    }
  }

  private drawTargets(ctx: CanvasRenderingContext2D, game: PinballGame, tick: number, pulse: number) {
    ctx.lineCap = "round";
    for (const d of game.dropTargets) {
      const s = d.seg;
      ctx.lineWidth = 8;
      if (d.down) {
        ctx.strokeStyle = "rgba(74, 222, 128, 0.18)";
      } else {
        ctx.strokeStyle = tick - d.hitTick < 10 ? "#ffffff" : "#4ade80";
        ctx.shadowColor = "#4ade80";
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    for (const t of game.standups) {
      const s = t.seg;
      ctx.lineWidth = 8;
      ctx.strokeStyle = tick - t.hitTick < 10 ? "#ffffff" : t.lit ? "#f472b6" : "rgba(244, 114, 182, 0.35)";
      ctx.shadowColor = "#f472b6";
      ctx.shadowBlur = t.lit ? 12 : 0;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    game.laneTargets.forEach((t, i) => {
      const next = game.laneNext === i;
      const done = i < game.laneNext;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = tick - t.hitTick < 10 ? "#ffffff" : done ? "#38bdf8" : next ? `rgba(56, 189, 248, ${0.35 + pulse * 0.5})` : "rgba(56, 189, 248, 0.2)";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = done || next ? 10 : 0;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0f172a";
      ctx.font = "800 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ABC"[i] ?? "", t.x, t.y + 0.5);
      ctx.textBaseline = "alphabetic";
    });
    // Special: a star, pulsing when lit.
    const sp = game.special;
    const lit = game.specialLit;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(tick / 60);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? sp.r + 3 : sp.r * 0.5;
      const a = (i * Math.PI) / 5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = tick - sp.hitTick < 12 ? "#ffffff" : lit ? "#fde047" : "rgba(253, 224, 71, 0.25)";
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = lit ? 14 + pulse * 10 : 0;
    ctx.fill();
    ctx.restore();
  }

  private drawBumpers(ctx: CanvasRenderingContext2D, game: PinballGame, alpha: number, tick: number) {
    for (const b of game.bumpers) {
      const info = PB_BUMPERS[b.type];
      const x = b.px + (b.x - b.px) * alpha;
      const y = b.py + (b.y - b.py) * alpha;
      const age = tick - b.hitTick;
      const hit = age >= 0 && age < 8;
      const r = b.r * (hit ? 1.08 : 1);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, hit ? "#ffffff" : info.color);
      g.addColorStop(1, hit ? info.color : "rgba(15, 23, 42, 0.95)");
      ctx.fillStyle = g;
      ctx.shadowColor = info.color;
      ctx.shadowBlur = hit ? 26 : 10;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 3;
      ctx.strokeStyle = info.color;
      ctx.stroke();
      // Recharging (explosive): the ring fills back up.
      const sinceScore = tick - b.lastScoreTick;
      if (b.type === "explosive" && sinceScore < info.cooldownTicks) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * sinceScore) / info.cooldownTicks);
        ctx.strokeStyle = "rgba(253, 224, 71, 0.8)";
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(248,250,252,0.9)";
      ctx.font = `800 ${b.type === "super" ? 12 : 10}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = b.type === "multiplier" ? `×${game.bonusX}` : b.type === "explosive" ? "TNT" : b.type === "super" ? "250" : b.type === "moving" ? "300" : "100";
      ctx.fillText(label, x, y + 0.5);
      ctx.textBaseline = "alphabetic";
    }
  }

  private drawSlings(ctx: CanvasRenderingContext2D, game: PinballGame, tick: number) {
    [PB_SLING_LEFT, PB_SLING_RIGHT].forEach((s, i) => {
      const hit = tick - game.slingHit[i]! < 8;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.lineTo(s.c.x, s.c.y);
      ctx.closePath();
      ctx.fillStyle = hit ? "rgba(240, 171, 252, 0.6)" : "rgba(240, 171, 252, 0.14)";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.c.x, s.c.y);
      ctx.lineWidth = hit ? 7 : 5;
      ctx.strokeStyle = hit ? "#ffffff" : "#f0abfc";
      ctx.shadowColor = "#f0abfc";
      ctx.shadowBlur = hit ? 20 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
    });
  }

  private drawFlippers(ctx: CanvasRenderingContext2D, game: PinballGame, alpha: number, table: PbTableDef) {
    for (const f of game.flippers) {
      const a = f.pangle + (f.angle - f.pangle) * alpha;
      const dir = f.side === "left" ? { x: Math.cos(a), y: Math.sin(a) } : { x: -Math.cos(a), y: Math.sin(a) };
      const n = { x: -dir.y, y: dir.x };
      const L = PB_FLIPPER.length;
      const r1 = PB_FLIPPER.pivotRadius;
      const r2 = PB_FLIPPER.tipRadius;
      const tip = { x: f.pivot.x + dir.x * L, y: f.pivot.y + dir.y * L };
      // Tapered capsule = pivot circle + tip circle + the quad between them (same shape as the
      // physics collider, independent of arc winding).
      ctx.beginPath();
      ctx.moveTo(f.pivot.x + n.x * r1, f.pivot.y + n.y * r1);
      ctx.lineTo(tip.x + n.x * r2, tip.y + n.y * r2);
      ctx.lineTo(tip.x - n.x * r2, tip.y - n.y * r2);
      ctx.lineTo(f.pivot.x - n.x * r1, f.pivot.y - n.y * r1);
      ctx.closePath();
      ctx.moveTo(f.pivot.x + r1, f.pivot.y);
      ctx.arc(f.pivot.x, f.pivot.y, r1, 0, Math.PI * 2);
      ctx.moveTo(tip.x + r2, tip.y);
      ctx.arc(tip.x, tip.y, r2, 0, Math.PI * 2);
      ctx.fillStyle = table.theme.flipper;
      ctx.shadowColor = table.theme.accent;
      ctx.shadowBlur = f.pressed ? 18 : 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(f.pivot.x, f.pivot.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
    }
  }

  private drawPlunger(ctx: CanvasRenderingContext2D, game: PinballGame) {
    const pull = game.plungerHeld ? game.plungerPower : 0;
    const tipY = PB_PLUNGER.tipY + pull * PB_PLUNGER.travel;
    // Spring.
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    const coils = 7;
    const bottom = PB_HEIGHT - 4;
    for (let i = 0; i <= coils * 2; i++) {
      const y = tipY + 6 + ((bottom - tipY - 6) * i) / (coils * 2);
      ctx.lineTo(i % 2 ? 572 : 548, y);
    }
    ctx.stroke();
    ctx.fillStyle = pull > 0 ? `hsl(${120 - pull * 120}, 90%, 55%)` : "#e2e8f0";
    ctx.fillRect(544, tipY, 32, 6);
    // Power gauge next to the lane.
    if (game.phase === "ready" || pull > 0) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
      ctx.fillRect(586, 760, 8, 120);
      ctx.fillStyle = `hsl(${120 - pull * 120}, 90%, 55%)`;
      ctx.fillRect(586, 880 - pull * 120, 8, pull * 120);
    }
  }

  private drawBall(ctx: CanvasRenderingContext2D, game: PinballGame, alpha: number, elevated: boolean) {
    if (game.phase === "ballLost" || game.phase === "over") return;
    const b = game.ball;
    const x = b.px + (b.x - b.px) * alpha;
    const y = b.py + (b.y - b.py) * alpha;
    this.trail.push({ x, y });
    if (this.trail.length > TRAIL) this.trail.shift();
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 500) {
      this.trail.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, b.r * (0.4 + (0.5 * i) / TRAIL), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(186, 230, 253, ${(0.25 * i) / TRAIL})`;
        ctx.fill();
      });
    }
    const r = b.r * (elevated ? 1.15 : 1);
    if (elevated) {
      ctx.beginPath();
      ctx.arc(x + 6, y + 8, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fill();
    }
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#cbd5e1");
    g.addColorStop(1, "#475569");
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.shadowColor = "#e0f2fe";
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  private drawIdle(ctx: CanvasRenderingContext2D, table: PbTableDef) {
    // Menu preview: bumpers and targets of the selected table, no ball.
    for (const b of table.bumpers) {
      const info = PB_BUMPERS[b.type];
      ctx.beginPath();
      ctx.arc(b.x, b.y, info.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = info.color;
      ctx.shadowColor = info.color;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    for (const s of table.dropTargets) {
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
    }
  }

  private drawBanner(ctx: CanvasRenderingContext2D, game: PinballGame, ts: number) {
    const b = game.banner;
    if (!b) return;
    const color = b.tone === "great" ? "#fde047" : b.tone === "good" ? "#4ade80" : b.tone === "bad" ? "#f87171" : "#e0f2fe";
    const wobble = this.reduceMotion ? 0 : Math.sin(ts / 120) * 2;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
    ctx.fillRect(70, 488, 420, 72);
    ctx.font = "900 30px system-ui, sans-serif";
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillText(b.text, 280, 522 + wobble);
    ctx.shadowBlur = 0;
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(b.sub, 280, 546);
    ctx.restore();
  }

  // --- particles & pop-ups ----------------------------------------------------------------------------

  private burst(x: number, y: number, count: number, color: string, speed: number) {
    const n = this.reduceMotion ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const max = 0.35 + Math.random() * 0.4;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, color, size: 1.5 + Math.random() * 2.5 });
    }
  }

  private stepParticles(dt: number) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 400 * dt;
      p.vx *= 0.97;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  private popup(x: number, y: number, text: string, color: string, big: boolean, now: number) {
    if (this.popups.length >= MAX_POPUPS) this.popups.shift();
    this.popups.push({ x, y, text, color, born: now, big });
  }

  private drawPopups(ctx: CanvasRenderingContext2D, ts: number) {
    const life = 900;
    this.popups = this.popups.filter((p) => ts - p.born < life);
    ctx.textAlign = "center";
    for (const p of this.popups) {
      const k = (ts - p.born) / life;
      ctx.globalAlpha = 1 - k;
      ctx.font = `800 ${p.big ? 20 : 13}px system-ui, sans-serif`;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y - 16 - k * 30);
    }
    ctx.globalAlpha = 1;
  }
}
