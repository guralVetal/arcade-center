import { createRng } from "../cube-lines/engine.js";
import { PB_FLIPPER_PIVOTS } from "./tables.js";
import { PinballGame, type PinballSettings } from "./engine.js";

export interface PinballAutopilotOptions {
  /** Chance (0…1) to miss a flip — how quickly the bot loses its balls. */
  missRate?: number;
  /** Stop after this much game time (ms). */
  maxMs?: number;
  /** Input step (ms). */
  stepMs?: number;
}

/**
 * A simple deterministic player used by tests (physics fuzzing, server verification, UI). It
 * launches with a random strong pull, flips when the ball drops into a flipper's reach and lets
 * the flipper fall again shortly after — like a human tapping the buttons.
 */
export function playPinball(settings: PinballSettings, options: PinballAutopilotOptions = {}): PinballGame {
  const { missRate = 0.15, maxMs = 20 * 60_000, stepMs = 17 } = options;
  const g = new PinballGame(settings);
  const rnd = createRng(settings.seed ^ 0x5bd1e995);
  let pullTarget = 0.7 + rnd() * 0.3;
  const flip = [
    { side: "left" as const, down: "leftDown" as const, up: "leftUp" as const, held: 0, cooldown: 0 },
    { side: "right" as const, down: "rightDown" as const, up: "rightUp" as const, held: 0, cooldown: 0 },
  ];
  for (let t = stepMs; !g.over && t < maxMs; t += stepMs) {
    g.advance(t);
    if (g.over) break;
    if (g.phase === "ready") {
      if (!g.plungerHeld) g.input("plungerDown", t);
      else if (g.plungerPower >= pullTarget) {
        g.input("plungerUp", t);
        pullTarget = 0.7 + rnd() * 0.3;
      }
    } else if (g.phase === "ballLost" && rnd() < 0.2) {
      g.input("next", t);
    }
    const b = g.ball;
    for (const f of flip) {
      if (f.held > 0) {
        if (--f.held === 0) { g.input(f.up, t); f.cooldown = 8; }
        continue;
      }
      if (f.cooldown > 0) { f.cooldown--; continue; }
      const pivot = PB_FLIPPER_PIVOTS[f.side];
      const reach = f.side === "left" ? b.x > pivot.x - 15 && b.x < pivot.x + 85 : b.x < pivot.x + 15 && b.x > pivot.x - 85;
      if (g.phase === "playing" && !g.onRamp && reach && b.y > 715 && b.y < 815 && b.vy > -20) {
        if (rnd() < missRate) { f.cooldown = 20; continue; }
        g.input(f.down, t);
        f.held = 7 + Math.floor(rnd() * 5);
      }
    }
  }
  g.advance(maxMs);
  return g;
}
