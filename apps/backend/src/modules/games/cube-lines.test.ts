import { describe, it, expect } from "vitest";
import { CubeLinesGame, encodeEvents } from "@pkg/shared";
import { verifyCubeLinesResult } from "./cube-lines.js";
import { BadRequestError } from "../../lib/http-errors.js";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const settings = { startLevel: 2, autoLevel: true };
const startedAt = new Date("2026-11-01T10:00:00Z");

/** Plays a short real game: move pieces around and hard-drop them until the stack tops out. */
const playFinishedGame = (seed = 1234) => {
  const game = new CubeLinesGame({ seed, ...settings });
  let t = 0;
  for (let i = 0; !game.over && i < 1000; i++) {
    t += 300;
    game.input(i % 3 === 0 ? "left" : i % 3 === 1 ? "cw" : "hard", t);
  }
  expect(game.over).toBe(true);
  return game;
};

const payloadOf = (game: CubeLinesGame) => {
  const s = game.stats();
  return {
    sessionId: SESSION_ID,
    events: encodeEvents(game.events),
    claimed: { score: s.score, lines: s.lines, level: s.level, durationMs: s.durationMs },
  };
};

const session = (seed = 1234) => ({ id: SESSION_ID, seed, settings, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

describe("verifyCubeLinesResult", () => {
  it("accepts an honest game and returns the replayed values", () => {
    const game = playFinishedGame();
    const res = verifyCubeLinesResult(session(), payloadOf(game), after(game.stats().durationMs + 2000));
    expect(res).toMatchObject({
      score: game.score,
      level: game.level,
      linesCleared: game.lines,
      difficulty: 2,
      durationSeconds: Math.round(game.stats().durationMs / 1000),
    });
    expect(res.details).toMatchObject({ autoLevel: true, piecesPlaced: game.piecesPlaced });
  });

  it("rejects an inflated score", () => {
    const game = playFinishedGame();
    const payload = payloadOf(game);
    payload.claimed.score += 1000;
    expect(() => verifyCubeLinesResult(session(), payload, after(10 * 60_000))).toThrow(/does not match/);
  });

  it("rejects a log replayed against a different session seed", () => {
    const game = playFinishedGame(1234);
    expect(() => verifyCubeLinesResult(session(999), payloadOf(game), after(10 * 60_000))).toThrow(BadRequestError);
  });

  it("rejects a game that took longer than the session existed", () => {
    const game = playFinishedGame();
    expect(() => verifyCubeLinesResult(session(), payloadOf(game), after(1000))).toThrow(/longer than the session|exceeds/);
  });

  it("rejects an unfinished game", () => {
    const game = new CubeLinesGame({ seed: 1234, ...settings });
    game.input("left", 100);
    const payload = {
      sessionId: SESSION_ID,
      events: encodeEvents(game.events),
      claimed: { score: 0, lines: 0, level: 2, durationMs: 100 },
    };
    // Without inputs the replay keeps running gravity until the stack tops out, so the
    // replayed game ends much later than the claimed 100ms → mismatch / duration error.
    expect(() => verifyCubeLinesResult(session(), payload, after(5_000))).toThrow(BadRequestError);
  });

  it("rejects malformed logs and implausible input rates", () => {
    const base = { sessionId: SESSION_ID, claimed: { score: 0, lines: 0, level: 2, durationMs: 0 } };
    expect(() => verifyCubeLinesResult(session(), { ...base, events: "zz.zz" }, after(60_000))).toThrow();
    const spam = Array.from({ length: 10_000 }, () => "l1").join(".");
    expect(() => verifyCubeLinesResult(session(), { ...base, events: spam }, after(60_000))).toThrow(/Implausible/);
  });
});
