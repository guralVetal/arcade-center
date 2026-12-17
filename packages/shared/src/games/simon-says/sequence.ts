/**
 * Simon Says sequence generator: a deterministic stream of button ids drawn from the session
 * seed. A round only ever appends to it, so earlier elements never change.
 */
import { createRng } from "../cube-lines/engine.js";

/** The same button never comes more than this many times in a row. */
export const SIMON_MAX_REPEAT = 2;

export class SimonSequence {
  private readonly rng: () => number;
  private readonly items: number[] = [];

  constructor(seed: number, readonly buttons: number) {
    if (!Number.isInteger(buttons) || buttons < 2) throw new Error("Simon needs at least two buttons");
    this.rng = createRng(seed);
  }

  get length(): number {
    return this.items.length;
  }

  /** The sequence so far (read-only view). */
  get values(): readonly number[] {
    return this.items;
  }

  at(index: number): number | undefined {
    return this.items[index];
  }

  /** Appends one random button and returns it. */
  extend(): number {
    let next = Math.floor(this.rng() * this.buttons);
    const tail = this.items.slice(-SIMON_MAX_REPEAT);
    if (tail.length === SIMON_MAX_REPEAT && tail.every((b) => b === next)) {
      // A third identical button in a row: shift to one of the other buttons instead.
      next = (next + 1 + Math.floor(this.rng() * (this.buttons - 1))) % this.buttons;
    }
    this.items.push(next);
    return next;
  }

  /** Grows the sequence to `length` elements. */
  extendTo(length: number): readonly number[] {
    while (this.items.length < length) this.extend();
    return this.items;
  }
}

/** The first `length` buttons of the sequence a seed produces. */
export const simonSequence = (seed: number, buttons: number, length: number): number[] =>
  [...new SimonSequence(seed, buttons).extendTo(length)];
