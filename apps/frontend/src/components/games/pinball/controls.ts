import type { PbAction, PinballGame } from "@pkg/shared";

export type PbControl = "left" | "right" | "plunger";

const DOWN: Record<PbControl, PbAction> = { left: "leftDown", right: "rightDown", plunger: "plungerDown" };
const UP: Record<PbControl, PbAction> = { left: "leftUp", right: "rightUp", plunger: "plungerUp" };

/** Keyboard layout: arrows / A D / Z X / Shift for flippers; Space / ↓ for the plunger. */
export const PB_KEYS: Record<string, PbControl> = {
  ArrowLeft: "left", KeyA: "left", KeyZ: "left", ShiftLeft: "left",
  ArrowRight: "right", KeyD: "right", KeyX: "right", ShiftRight: "right", Slash: "right",
  Space: "plunger", ArrowDown: "plunger",
};

/**
 * Input manager. A control (left flipper, right flipper, plunger) can be held by several sources
 * at once — a key, a finger on the on-screen button, a finger on the table — and is "up" only
 * when every source let go. So both flippers can be held together, multi-touch works, and a
 * second finger lifting doesn't drop a flipper still held by the first.
 */
export class PinballControls {
  private holders: Record<PbControl, Set<string>> = { left: new Set(), right: new Set(), plunger: new Set() };

  constructor(private readonly send: (action: PbAction) => void) {}

  isDown(control: PbControl): boolean {
    return this.holders[control].size > 0;
  }

  press(control: PbControl, source: string) {
    const set = this.holders[control];
    const was = set.size > 0;
    set.add(source);
    if (!was) this.send(DOWN[control]);
  }

  release(control: PbControl, source: string) {
    const set = this.holders[control];
    if (!set.delete(source)) return;
    if (set.size === 0) this.send(UP[control]);
  }

  /** Releases whatever a source holds (a pointer that was lifted or cancelled). */
  releaseSource(source: string) {
    for (const c of Object.keys(this.holders) as PbControl[]) this.release(c, source);
  }

  /** Focus lost / tab hidden: everything goes up. */
  releaseAll() {
    for (const c of Object.keys(this.holders) as PbControl[]) {
      if (this.holders[c].size === 0) continue;
      this.holders[c].clear();
      this.send(UP[c]);
    }
  }

  /**
   * Brings the engine in line with what is held right now — after a pause, inputs released
   * meanwhile (which the paused game ignored) are applied as soon as it runs again.
   */
  sync(game: PinballGame) {
    const state: Record<PbControl, boolean> = {
      left: game.flippers[0].pressed, right: game.flippers[1].pressed, plunger: game.plungerHeld,
    };
    for (const c of Object.keys(this.holders) as PbControl[]) {
      const held = this.isDown(c);
      if (held !== state[c]) this.send(held ? DOWN[c] : UP[c]);
    }
  }
}
