/**
 * Procedurally drawn sprites for Space Shooter — no image files or external URLs. Every sprite is
 * rendered once into an offscreen canvas and then blitted (and rotated) each frame, which is far
 * cheaper than redrawing paths with gradients and glow every frame.
 */
import {
  SPACE_ASTEROIDS,
  SPACE_BONUS_INFO,
  SPACE_BOSSES,
  SPACE_ENEMIES,
  SPACE_WEAPON_INFO,
  type SpaceAsteroidType,
  type SpaceBonus,
  type SpaceBossType,
  type SpaceEnemyType,
  type SpaceWeapon,
} from "@pkg/shared";

/** Sprites are drawn at this many device pixels per logical pixel (sharp up to ~2× scaling). */
export const SPRITE_SCALE = 2;

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Logical size (the canvas is SPRITE_SCALE times larger). */
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

const makeSprite = (w: number, h: number, draw: (ctx: Ctx) => void): Sprite | null => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * SPRITE_SCALE);
  canvas.height = Math.ceil(h * SPRITE_SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
  ctx.translate(w / 2, h / 2);
  draw(ctx);
  return { canvas, w, h };
};

/** Small deterministic RNG for sprite shapes (purely visual). */
const shapeRng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const poly = (ctx: Ctx, pts: number[][], close = true) => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x!, y!) : ctx.lineTo(x!, y!)));
  if (close) ctx.closePath();
};

const mirror = (pts: number[][]) => [...pts, ...[...pts].reverse().map(([x, y]) => [-x!, y!])];

const glowStroke = (ctx: Ctx, color: string, width: number, blur: number) => {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
};

const linear = (ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
};

const radial = (ctx: Ctx, x: number, y: number, r: number, stops: [number, string][]) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
};

// --- Player ship (3 upgrade tiers) ----------------------------------------------------------

const drawPlayer = (ctx: Ctx, tier: number) => {
  const trim = tier >= 2 ? "#facc15" : "#22d3ee";
  // Wings.
  poly(ctx, mirror([[0, -6], [10, 2], [24, 14], [24, 20], [8, 16]]));
  ctx.fillStyle = linear(ctx, -24, 0, 24, 0, [[0, "#1e3a8a"], [0.5, "#3b82f6"], [1, "#1e3a8a"]]);
  ctx.fill();
  glowStroke(ctx, trim, 1.2, 6);
  if (tier >= 1) {
    // Wing pods.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(s * 21 - 3, 4, 6, 16, 3);
      ctx.fillStyle = linear(ctx, 0, 4, 0, 20, [[0, "#e2e8f0"], [1, "#64748b"]]);
      ctx.fill();
      ctx.fillStyle = trim;
      ctx.fillRect(s * 21 - 1, 2, 2, 4);
    }
  }
  if (tier >= 2) {
    // Rear fins.
    poly(ctx, mirror([[4, 12], [14, 26], [6, 22]]));
    ctx.fillStyle = "#b45309";
    ctx.fill();
    glowStroke(ctx, "#facc15", 1, 5);
  }
  // Fuselage.
  poly(ctx, mirror([[0, -24], [5, -14], [8, 2], [7, 18], [3, 22]]));
  ctx.fillStyle = linear(ctx, -8, 0, 8, 0, [[0, "#94a3b8"], [0.45, "#f8fafc"], [1, "#64748b"]]);
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Cockpit.
  ctx.beginPath();
  ctx.ellipse(0, -8, 3.4, 7, 0, 0, Math.PI * 2);
  ctx.fillStyle = radial(ctx, -1, -10, 8, [[0, "#e0f2fe"], [0.4, "#38bdf8"], [1, "#0c4a6e"]]);
  ctx.fill();
  // Neon stripe.
  poly(ctx, [[0, -20], [0, 16]], false);
  glowStroke(ctx, trim, 0.8, 4);
};

// --- Enemies ----------------------------------------------------------------------------------

const drawEnemy = (ctx: Ctx, type: SpaceEnemyType) => {
  switch (type) {
    case "fighter":
      poly(ctx, mirror([[0, 16], [5, 6], [15, -4], [15, -10], [6, -6], [3, -14]]));
      ctx.fillStyle = linear(ctx, 0, -14, 0, 16, [[0, "#7f1d1d"], [0.6, "#ef4444"], [1, "#fecaca"]]);
      ctx.fill();
      glowStroke(ctx, "#f87171", 1.2, 6);
      ctx.beginPath();
      ctx.ellipse(0, 2, 2.6, 5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#fde68a";
      ctx.fill();
      break;
    case "heavy":
      poly(ctx, mirror([[0, 24], [12, 20], [26, 6], [26, -12], [16, -22], [6, -24]]));
      ctx.fillStyle = linear(ctx, 0, -24, 0, 24, [[0, "#431407"], [0.5, "#c2410c"], [1, "#fdba74"]]);
      ctx.fill();
      glowStroke(ctx, "#fb923c", 1.5, 8);
      // Armour plates.
      ctx.strokeStyle = "rgba(15, 23, 42, 0.7)";
      ctx.lineWidth = 1.2;
      for (const y of [-12, -2, 8]) {
        poly(ctx, [[-20, y], [20, y]], false);
        ctx.stroke();
      }
      for (const x of [-14, 0, 14]) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(x - 2.5, 14, 5, 10);
        ctx.fillStyle = "#fde68a";
        ctx.fillRect(x - 1, 22, 2, 3);
      }
      break;
    case "interceptor":
      poly(ctx, mirror([[0, 16], [3, 4], [14, -12], [4, -8], [2, -14]]));
      ctx.fillStyle = linear(ctx, 0, -14, 0, 16, [[0, "#713f12"], [0.5, "#eab308"], [1, "#fef9c3"]]);
      ctx.fill();
      glowStroke(ctx, "#facc15", 1.2, 6);
      poly(ctx, [[0, -10], [0, 12]], false);
      glowStroke(ctx, "#fff7ed", 0.8, 3);
      break;
    case "alien":
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = linear(ctx, 0, -6, 0, 10, [[0, "#86efac"], [1, "#14532d"]]);
      ctx.fill();
      glowStroke(ctx, "#4ade80", 1.2, 6);
      ctx.beginPath();
      ctx.arc(0, -3, 8, Math.PI, 0);
      ctx.fillStyle = "rgba(187, 247, 208, 0.75)";
      ctx.fill();
      for (const x of [-3, 3]) {
        ctx.beginPath();
        ctx.arc(x, -4, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = "#052e16";
        ctx.fill();
      }
      for (const x of [-10, -3.5, 3.5, 10]) {
        ctx.beginPath();
        ctx.arc(x, 6, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = "#fef08a";
        ctx.fill();
      }
      break;
    case "spitter":
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 ? 13 : 17;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = radial(ctx, 0, -2, 18, [[0, "#d9f99d"], [0.6, "#65a30d"], [1, "#1a2e05"]]);
      ctx.fill();
      glowStroke(ctx, "#a3e635", 1.2, 7);
      ctx.beginPath();
      ctx.ellipse(0, 5, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#1a2e05";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -4, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#fef9c3";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -4, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = "#7f1d1d";
      ctx.fill();
      break;
  }
};

// --- Bosses -----------------------------------------------------------------------------------

const drawBoss = (ctx: Ctx, type: SpaceBossType) => {
  const color = SPACE_BOSSES[type].color;
  switch (type) {
    case "cruiser":
      poly(ctx, mirror([[0, 50], [14, 40], [22, 10], [54, 0], [54, -14], [24, -22], [14, -46], [4, -50]]));
      ctx.fillStyle = linear(ctx, 0, -50, 0, 50, [[0, "#052e16"], [0.5, "#15803d"], [1, "#86efac"]]);
      ctx.fill();
      glowStroke(ctx, color, 2, 12);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 40, -6, 9, 14, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#14532d";
        ctx.fill();
        glowStroke(ctx, "#4ade80", 1.2, 6);
      }
      ctx.beginPath();
      ctx.ellipse(0, 8, 8, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, 0, 6, 16, [[0, "#ecfccb"], [1, "#166534"]]);
      ctx.fill();
      break;
    case "destroyer":
      poly(ctx, mirror([[0, 58], [10, 46], [16, 24], [60, 8], [56, -10], [30, -16], [22, -50], [8, -58]]));
      ctx.fillStyle = linear(ctx, 0, -58, 0, 58, [[0, "#450a0a"], [0.5, "#b91c1c"], [1, "#fca5a5"]]);
      ctx.fill();
      glowStroke(ctx, color, 2, 12);
      ctx.strokeStyle = "rgba(15,23,42,0.6)";
      ctx.lineWidth = 1.5;
      for (const y of [-30, -10, 10, 30]) { poly(ctx, [[-14, y], [14, y]], false); ctx.stroke(); }
      for (const x of [-44, -26, 26, 44]) {
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(x - 3, 6, 6, 18);
        ctx.fillStyle = "#fecaca";
        ctx.fillRect(x - 1.5, 22, 3, 4);
      }
      break;
    case "monster":
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * (0.15 + (i / 7) * 0.7);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
        ctx.quadraticCurveTo(Math.cos(a) * 52 + (i % 2 ? 10 : -10), Math.sin(a) * 52, Math.cos(a) * 58, Math.sin(a) * 60);
        ctx.strokeStyle = "#6b21a8";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, -4, 46, 40, 0, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, -10, -18, 60, [[0, "#e9d5ff"], [0.35, "#a855f7"], [1, "#2e1065"]]);
      ctx.fill();
      glowStroke(ctx, color, 2, 14);
      for (const [x, y, r] of [[-26, -18, 5], [24, -24, 4], [-18, 16, 3.5], [28, 10, 5]]) {
        ctx.beginPath();
        ctx.arc(x!, y!, r!, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(46, 16, 101, 0.6)";
        ctx.fill();
      }
      // Eye socket (the pupil is drawn live and follows the player).
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 14, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#fef9c3";
      ctx.fill();
      break;
    case "mothership":
      ctx.beginPath();
      ctx.ellipse(0, 6, 72, 26, 0, 0, Math.PI * 2);
      ctx.fillStyle = linear(ctx, 0, -20, 0, 32, [[0, "#bae6fd"], [0.5, "#0369a1"], [1, "#082f49"]]);
      ctx.fill();
      glowStroke(ctx, color, 2, 14);
      ctx.beginPath();
      ctx.ellipse(0, -10, 34, 26, 0, Math.PI, 0);
      ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
      ctx.fill();
      glowStroke(ctx, "#e0f2fe", 1, 6);
      ctx.beginPath();
      ctx.ellipse(0, 22, 22, 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#0c4a6e";
      ctx.fill();
      break;
    case "overlord":
      poly(ctx, mirror([[0, 56], [18, 40], [40, 36], [70, 0], [52, -6], [44, -40], [28, -24], [16, -54], [6, -34], [0, -60]]));
      ctx.fillStyle = linear(ctx, 0, -60, 0, 56, [[0, "#422006"], [0.45, "#a16207"], [0.8, "#fde047"], [1, "#fef9c3"]]);
      ctx.fill();
      glowStroke(ctx, color, 2.2, 16);
      ctx.strokeStyle = "rgba(66, 32, 6, 0.6)";
      ctx.lineWidth = 1.5;
      for (const r of [20, 32]) { ctx.beginPath(); ctx.arc(0, 4, r, 0, Math.PI * 2); ctx.stroke(); }
      break;
  }
};

// --- Asteroids --------------------------------------------------------------------------------

const drawAsteroid = (ctx: Ctx, type: SpaceAsteroidType, variant: number) => {
  const r = SPACE_ASTEROIDS[type].radius;
  const rnd = shapeRng(variant * 97 + r);
  const n = 11 + Math.floor(rnd() * 4);
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.78 + rnd() * 0.24);
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  const palette: Record<SpaceAsteroidType, [string, string, string]> = {
    small: ["#d6d3d1", "#78716c", "#292524"],
    medium: ["#d6d3d1", "#78716c", "#292524"],
    large: ["#e7e5e4", "#8a817c", "#1c1917"],
    armored: ["#e2e8f0", "#64748b", "#0f172a"],
    explosive: ["#57534e", "#292524", "#0c0a09"],
  };
  const [hi, mid, lo] = palette[type];
  ctx.fillStyle = radial(ctx, -r * 0.35, -r * 0.35, r * 1.4, [[0, hi], [0.45, mid], [1, lo]]);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  // Craters.
  for (let i = 0; i < 2 + Math.floor(r / 8); i++) {
    const x = (rnd() - 0.5) * r * 1.2;
    const y = (rnd() - 0.5) * r * 1.2;
    const cr = r * (0.1 + rnd() * 0.16);
    ctx.beginPath();
    ctx.arc(x, y, cr, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - cr * 0.25, y - cr * 0.25, cr * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
  }
  if (type === "armored") {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.9)";
    ctx.lineWidth = 2.2;
    for (const y of [-r * 0.35, r * 0.25]) {
      ctx.beginPath();
      ctx.moveTo(-r, y);
      ctx.lineTo(r, y + r * 0.1);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-r * 0.7 + i * r * 0.28, -r * 0.35 + i * 0.6, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = "#f1f5f9";
      ctx.fill();
    }
  }
  if (type === "explosive") {
    ctx.shadowColor = "#f97316";
    ctx.shadowBlur = 8;
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      let x = (rnd() - 0.5) * r * 0.4;
      let y = (rnd() - 0.5) * r * 0.4;
      ctx.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        x += (rnd() - 0.5) * r * 0.9;
        y += (rnd() - 0.5) * r * 0.9;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
};

// --- Glows, bonuses ---------------------------------------------------------------------------

const drawGlow = (ctx: Ctx, color: string, r: number) => {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = radial(ctx, 0, 0, r, [[0, "#ffffff"], [0.2, color], [0.55, `${color}55`], [1, `${color}00`]]);
  ctx.fill();
};

export const BONUS_GLYPHS: Record<SpaceBonus, string> = {
  weapon: "W", shield: "S", health: "+", life: "♥", speed: "»", rapid: "R", bomb: "B", score: "$",
};

const drawBonus = (ctx: Ctx, type: SpaceBonus) => {
  const color = SPACE_BONUS_INFO[type].color;
  drawGlow(ctx, color, 22);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
  ctx.fill();
  glowStroke(ctx, color, 2, 8);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(BONUS_GLYPHS[type], 0, 1);
};

// --- Cache ------------------------------------------------------------------------------------

export class SpriteCache {
  private cache = new Map<string, Sprite | null>();

  private get(key: string, w: number, h: number, draw: (ctx: Ctx) => void): Sprite | null {
    let s = this.cache.get(key);
    if (s === undefined) {
      s = makeSprite(w, h, draw);
      this.cache.set(key, s);
    }
    return s;
  }

  player(tier: number) {
    return this.get(`player-${tier}`, 60, 60, (ctx) => drawPlayer(ctx, tier));
  }

  enemy(type: SpaceEnemyType) {
    const d = SPACE_ENEMIES[type].radius * 2 + 16;
    return this.get(`enemy-${type}`, d, d, (ctx) => drawEnemy(ctx, type));
  }

  boss(type: SpaceBossType) {
    const d = SPACE_BOSSES[type].radius * 2 + 40;
    return this.get(`boss-${type}`, d, d, (ctx) => drawBoss(ctx, type));
  }

  asteroid(type: SpaceAsteroidType, variant: number) {
    const d = SPACE_ASTEROIDS[type].radius * 2 + 6;
    return this.get(`ast-${type}-${variant}`, d, d, (ctx) => drawAsteroid(ctx, type, variant));
  }

  glow(color: string, r: number) {
    return this.get(`glow-${color}-${r}`, r * 2, r * 2, (ctx) => drawGlow(ctx, color, r));
  }

  bonus(type: SpaceBonus) {
    return this.get(`bonus-${type}`, 46, 46, (ctx) => drawBonus(ctx, type));
  }

  weaponColor(w: SpaceWeapon) {
    return SPACE_WEAPON_INFO[w].color;
  }
}
