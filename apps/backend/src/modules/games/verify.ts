import { BadRequestError } from "../../lib/http-errors.js";
import type { SessionForVerification } from "./registry.js";

/** Clock skew / network latency allowance when comparing game time with server wall time. */
export const DURATION_TOLERANCE_MS = 5_000;
export const MAX_EVENTS = 200_000;

/** Decodes a replay log and runs the cheap sanity checks that precede a full replay. */
export function decodeReplayLog<E extends { t: number }>(
  codec: { decode(encoded: string): E[] },
  encoded: string,
  session: SessionForVerification,
  now: Date,
  maxInputsPerSecond: number,
): E[] {
  let events: E[];
  try {
    events = codec.decode(encoded);
  } catch {
    throw new BadRequestError("BAD_REQUEST", "Malformed event log");
  }
  if (events.length > MAX_EVENTS) throw new BadRequestError("BAD_REQUEST", "Event log too long");

  const lastInputAt = events.at(-1)?.t ?? 0;
  if (lastInputAt > sessionWallMs(session, now) + DURATION_TOLERANCE_MS) {
    throw new BadRequestError("BAD_REQUEST", "Event log is longer than the session");
  }
  // Sustained input rate check (only meaningful over a few seconds).
  if (lastInputAt > 5_000 && events.length / (lastInputAt / 1000) > maxInputsPerSecond) {
    throw new BadRequestError("BAD_REQUEST", "Implausible input rate");
  }
  return events;
}

export const sessionWallMs = (session: SessionForVerification, now: Date) =>
  now.getTime() - session.startedAt.getTime();

/** Checks the replayed game: it must be finished and fit into the session's wall-clock time. */
export function assertReplayFinished(
  replayed: { over: boolean; durationMs: number },
  session: SessionForVerification,
  now: Date,
): void {
  if (!replayed.over) throw new BadRequestError("BAD_REQUEST", "Game is not finished");
  if (replayed.durationMs > sessionWallMs(session, now) + DURATION_TOLERANCE_MS) {
    throw new BadRequestError("BAD_REQUEST", "Game duration exceeds session time");
  }
}

/** Every claimed value must equal the replayed one exactly. */
export function assertClaimsMatch<T extends Record<string, number | boolean>>(
  claimed: T, replayed: Record<keyof T, number | boolean>,
): void {
  const mismatched = (Object.keys(claimed) as (keyof T)[]).filter((k) => claimed[k] !== replayed[k]);
  if (mismatched.length > 0) {
    const pick = (src: Record<keyof T, number | boolean>) => Object.fromEntries(mismatched.map((k) => [k, src[k]]));
    throw new BadRequestError("BAD_REQUEST", "Result does not match the game replay", {
      claimed: pick(claimed),
      replayed: pick(replayed),
    });
  }
}
