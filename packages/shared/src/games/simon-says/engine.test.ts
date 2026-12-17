import { describe, expect, it } from "vitest";
import {
  SIMON_ACHIEVEMENT_RULES,
  SIMON_BUTTONS,
  SIMON_DIFFICULTIES,
  SIMON_MODES,
  SIMON_PLAYABLE_MODES,
  SIMON_SAYS_ACHIEVEMENTS,
  SIMON_SPEED,
  SIMON_TIMING,
  SIMON_VICTORY_ROUNDS,
  SimonGame,
  SimonSequence,
  replaySimon,
  simonComboMultiplier,
  simonEventCodec,
  simonResponseLimitMs,
  simonRoundScore,
  simonRoundTiming,
  simonSequence,
  type SimonFx,
  type SimonMode,
} from "./index.js";

const SEED = 4242;
const game = (difficulty = 1, mode: SimonMode = "classic", seed = SEED) => new SimonGame({ seed, difficulty, mode });

/** Runs the clock to the player's turn (or the end of the game). */
const toTurn = (g: SimonGame) => {
  while (!g.over && g.phase !== "repeat") g.advance(g.phaseEndsAt);
  return g;
};
/** The buttons the player must press this round, in order (reversed in Reverse mode). */
const answer = (g: SimonGame) => {
  const seq = g.sequence.values.slice(0, g.round);
  return g.modeConfig.reverse ? [...seq].reverse() : [...seq];
};
/** Repeats the current round correctly, one press every `gapMs`. */
const playRound = (g: SimonGame, gapMs = 400) => {
  toTurn(g);
  for (const b of answer(g)) expect(g.input("press", b, g.t + gapMs)).toBe(true);
};
const playRounds = (g: SimonGame, n: number, gapMs = 400) => {
  for (let i = 0; i < n; i++) playRound(g, gapMs);
  return g;
};
/** A button that is NOT the one expected next. */
const wrongButton = (g: SimonGame) => (answer(g)[g.inputIndex]! + 1) % g.buttons;
const fxTypes = (fx: SimonFx[]) => fx.map((f) => f.type);

describe("configuration", () => {
  it("has five difficulties, four buttons up to Hard and six on Expert", () => {
    expect(SIMON_DIFFICULTIES.map((d) => d.name)).toEqual(["Beginner", "Easy", "Medium", "Hard", "Expert"]);
    expect(SIMON_DIFFICULTIES.map((d) => d.buttons)).toEqual([4, 4, 4, 4, 6]);
    expect(SIMON_DIFFICULTIES.map((d) => [d.flashMs, d.gapMs])).toEqual([[700, 400], [550, 300], [400, 250], [300, 180], [260, 150]]);
    // Beginner / Easy have no response limit; the rest do, and it shrinks with difficulty.
    expect([1, 2, 3, 4, 5].map((l) => simonResponseLimitMs(l, 4))).toEqual([null, null, 10_000, 7_000, 6_100]);
  });

  it("gives every button its own colour and tone (C, E, G, A for the classic four)", () => {
    expect(SIMON_BUTTONS.slice(0, 4).map((b) => [b.code, b.note[0]])).toEqual([["green", "C"], ["red", "E"], ["yellow", "G"], ["blue", "A"]]);
    expect(new Set(SIMON_BUTTONS.map((b) => b.frequency)).size).toBe(SIMON_BUTTONS.length);
    expect(new Set(SIMON_BUTTONS.map((b) => b.color)).size).toBe(SIMON_BUTTONS.length);
    expect(SIMON_BUTTONS.length).toBeGreaterThanOrEqual(6);
  });

  it("offers Classic and Time Attack (plus Survival, Reverse) and reserves Challenge", () => {
    expect(SIMON_PLAYABLE_MODES).toEqual(["classic", "timeAttack", "survival", "reverse"]);
    expect(SIMON_MODES.challenge.available).toBe(false);
    expect(() => game(1, "challenge")).toThrow(/not available/);
  });

  it("speeds the demonstration up with the rounds but never below the perceivable floor", () => {
    expect(simonRoundTiming(3, 1)).toMatchObject({ flashMs: 400, gapMs: 250 });
    const r5 = simonRoundTiming(3, 5);
    expect(r5.flashMs).toBeLessThan(400);
    expect(r5.gapMs).toBeLessThan(250);
    for (const d of SIMON_DIFFICULTIES) {
      const late = simonRoundTiming(d.level, 200);
      expect(late.flashMs).toBeGreaterThanOrEqual(SIMON_SPEED.minFlashMs);
      expect(late.gapMs).toBeGreaterThanOrEqual(SIMON_SPEED.minGapMs);
      expect(late.flashMs).toBeGreaterThanOrEqual(Math.round(d.flashMs * SIMON_SPEED.minFactor));
      expect(simonRoundTiming(d.level, 201)).toEqual(late);
    }
  });
});

describe("sequence generation", () => {
  it("is deterministic per seed and only ever appends", () => {
    const a = new SimonSequence(SEED, 4);
    const snapshots: number[][] = [];
    for (let i = 0; i < 30; i++) {
      a.extend();
      snapshots.push([...a.values]);
    }
    snapshots.forEach((s, i) => {
      expect(s).toHaveLength(i + 1);
      if (i > 0) expect(s.slice(0, i)).toEqual(snapshots[i - 1]);
    });
    expect(simonSequence(SEED, 4, 30)).toEqual(snapshots.at(-1));
    expect(simonSequence(SEED + 1, 4, 30)).not.toEqual(snapshots.at(-1));
  });

  it("uses every button, stays in range and never repeats one more than twice in a row", () => {
    for (const buttons of [4, 6]) {
      const seq = simonSequence(99, buttons, 600);
      expect(new Set(seq).size).toBe(buttons);
      expect(seq.every((b) => Number.isInteger(b) && b >= 0 && b < buttons)).toBe(true);
      expect(seq.some((b, i) => i >= 2 && b === seq[i - 1] && b === seq[i - 2])).toBe(false);
    }
  });

  it("the game starts with one element and adds exactly one per round", () => {
    const g = game();
    expect(g.sequence.length).toBe(1);
    const expected = simonSequence(SEED, 4, 6);
    for (let round = 1; round <= 5; round++) {
      toTurn(g);
      expect(g.round).toBe(round);
      expect([...g.sequence.values]).toEqual(expected.slice(0, round));
      playRound(g);
    }
  });
});

describe("demonstration", () => {
  it("lights each button of the round once, in order, with the configured timings", () => {
    const g = playRounds(game(3), 2);
    g.drainFx();
    g.advance(g.phaseEndsAt); // roundComplete → watch (round 3)
    expect(g.phase).toBe("watch");
    const watchStart = g.t;
    const { flashMs, gapMs, inputDelayMs } = simonRoundTiming(3, 3);
    const seen: number[] = [];
    const litAt: number[] = [];
    let prev: number | null = null;
    for (let t = watchStart; g.phase === "watch"; t += 1) {
      g.advance(t);
      const lit = g.demoButton;
      if (lit !== null && prev === null) { seen.push(lit); litAt.push(g.t); }
      prev = lit;
    }
    expect(seen).toEqual(simonSequence(SEED, 4, 3));
    expect(litAt[0]! - watchStart).toBe(SIMON_TIMING.leadInMs);
    expect(litAt[1]! - litAt[0]!).toBe(flashMs + gapMs);
    const flashes = g.drainFx().filter((f) => f.type === "flash");
    expect(flashes).toEqual(seen.map((button, index) => ({ type: "flash", button, index, durationMs: flashMs })));
    // The player's turn starts after the last flash plus the input delay.
    expect(g.phase).toBe("repeat");
    expect(g.phaseStartedAt).toBe(watchStart + SIMON_TIMING.leadInMs + 3 * (flashMs + gapMs) - gapMs + inputDelayMs);
  });

  it("produces the same state for one big time jump as for many small frames", () => {
    const frames = game(4);
    const jump = game(4);
    for (let t = 0; t <= 9000; t += 7) frames.advance(t);
    jump.advance(8995);
    frames.advance(8995);
    expect(jump.stats()).toEqual(frames.stats());
    expect(jump.phase).toBe(frames.phase);
    expect(fxTypes(jump.drainFx())).toEqual(fxTypes(frames.drainFx()));
  });

  it("ignores input during the intro and the demonstration and never logs it", () => {
    const g = game();
    expect(g.acceptsInput).toBe(false);
    expect(g.input("press", 0, 100)).toBe(false);
    g.advance(SIMON_TIMING.introMs + SIMON_TIMING.leadInMs + 50);
    expect(g.phase).toBe("watch");
    expect(g.demoButton).toBe(g.sequence.at(0));
    for (let b = 0; b < 4; b++) expect(g.input("press", b, g.t + 5)).toBe(false);
    expect(g.events).toHaveLength(0);
    expect(g.stats()).toMatchObject({ mistakes: 0, correctPresses: 0, score: 0 });
    toTurn(g);
    expect(g.acceptsInput).toBe(true);
    expect(g.input("press", g.sequence.at(0)!, g.t + 300)).toBe(true);
  });
});

describe("input", () => {
  it("compares every press with the sequence and completes the round on the last one", () => {
    const g = playRounds(game(), 2);
    toTurn(g);
    const [a, b, c] = answer(g);
    expect(g.input("press", a!, g.t + 300)).toBe(true);
    expect(g).toMatchObject({ inputIndex: 1, phase: "repeat", roundsCompleted: 2 });
    expect(g.input("press", b!, g.t + 300)).toBe(true);
    expect(g).toMatchObject({ inputIndex: 2, phase: "repeat" });
    expect(g.input("press", c!, g.t + 300)).toBe(true);
    expect(g).toMatchObject({ phase: "roundComplete", roundsCompleted: 3, maxSequence: 3 });
    expect(g.lastRound).toMatchObject({ round: 3, length: 3, combo: 3, inputMs: 900 });
    // Nothing is accepted between rounds; the next round starts only after the pause.
    expect(g.input("press", a!, g.t + 100)).toBe(false);
    expect(g.round).toBe(3);
    g.advance(g.phaseEndsAt);
    expect(g).toMatchObject({ phase: "watch", round: 4, inputIndex: 0 });
    expect(g.sequence.length).toBe(4);
  });

  it("ends a Classic game on the first wrong button", () => {
    const g = playRounds(game(), 3);
    toTurn(g);
    g.input("press", answer(g)[0]!, g.t + 300);
    const wrong = wrongButton(g);
    expect(g.input("press", wrong, g.t + 300)).toBe(true);
    expect(g).toMatchObject({ over: true, phase: "over", endReason: "mistake" });
    expect(g.lastMistake).toEqual({ reason: "mistake", expected: answer(g)[1], pressed: wrong });
    expect(g.stats()).toMatchObject({ roundsCompleted: 3, maxSequence: 3, mistakes: 1, level: 4, combo: 0, maxCombo: 3 });
    // A finished game takes no input and its clock is frozen.
    const endedAt = g.stats().durationMs;
    expect(g.input("press", 0, g.t + 500)).toBe(false);
    expect(g.advance(g.t + 60_000)).toBe(false);
    expect(g.stats().durationMs).toBe(endedAt);
  });

  it("rejects unknown buttons and bounced double taps", () => {
    const g = playRounds(game(), 1);
    toTurn(g);
    const [first, second] = answer(g);
    for (const bad of [-1, 4, 1.5, Number.NaN]) expect(g.input("press", bad, g.t + 100)).toBe(false);
    expect(g.input("press", first!, g.t + 300)).toBe(true);
    // The same physical tap delivered twice (touch + mouse, key bounce) counts once.
    expect(g.input("press", first!, g.t + SIMON_TIMING.minPressGapMs - 1)).toBe(false);
    expect(g).toMatchObject({ inputIndex: 1, mistakes: 0, over: false });
    expect(g.input("press", second!, g.t + SIMON_TIMING.minPressGapMs)).toBe(true);
    expect(g.roundsCompleted).toBe(2);
    expect(g.events.filter((e) => e.action === "press")).toHaveLength(3);
  });

  it("Expert plays with six buttons", () => {
    const g = game(5);
    expect(g.buttons).toBe(6);
    playRounds(g, 12, 250);
    expect(g.roundsCompleted).toBe(12);
    expect(Math.max(...g.sequence.values)).toBeGreaterThan(3);
    toTurn(g);
    expect(g.input("press", 6, g.t + 100)).toBe(false);
  });

  it("times out the response on difficulties with a limit, but never on Beginner", () => {
    const medium = toTurn(game(3));
    const limit = simonResponseLimitMs(3, 1)!;
    expect(medium.responseLeftMs).toBe(limit);
    medium.advance(medium.t + limit - 1);
    expect(medium).toMatchObject({ over: false, responseLeftMs: 1 });
    medium.advance(medium.t + 1);
    expect(medium).toMatchObject({ over: true, endReason: "timeout", timeouts: 1, mistakes: 1 });
    expect(medium.lastMistake).toMatchObject({ reason: "timeout", pressed: null });

    const beginner = toTurn(game(1));
    expect(beginner.responseLeftMs).toBeNull();
    beginner.advance(beginner.t + 3_600_000);
    expect(beginner).toMatchObject({ over: false, phase: "repeat" });
  });
});

describe("scoring and combo", () => {
  it("combo multiplier tiers follow the rounds completed in a row", () => {
    expect([0, 1, 2, 3, 4, 5, 9, 10, 19, 20, 50].map(simonComboMultiplier)).toEqual([1, 1, 1.2, 1.5, 1.5, 2, 2, 3, 3, 5, 5]);
  });

  it("a round is worth 100 + 10 per button, times combo and difficulty, plus milestones", () => {
    const slow = { inputMs: 60_000 };
    expect(simonRoundScore({ level: 1, round: 1, length: 1, streak: 1, ...slow })).toMatchObject({ base: 110, speedBonus: 0, comboMultiplier: 1, points: 110 });
    expect(simonRoundScore({ level: 1, round: 3, length: 3, streak: 3, ...slow }).points).toBe(195);
    expect(simonRoundScore({ level: 3, round: 3, length: 3, streak: 3, ...slow }).points).toBe(293);
    // Round 5 is a milestone: (150 × 2) + 250.
    expect(simonRoundScore({ level: 1, round: 5, length: 5, streak: 5, ...slow })).toMatchObject({ milestoneBonus: 250, points: 550 });
    expect(simonRoundScore({ level: 5, round: 5, length: 5, streak: 1, ...slow })).toMatchObject({ milestoneBonus: 750, points: 1200 });
  });

  it("the speed bonus rewards fast correct rounds but stays far below the round's base", () => {
    const at = (inputMs: number, level = 1) => simonRoundScore({ level, round: 6, length: 6, streak: 1, inputMs }).speedBonus;
    expect(at(6 * 900)).toBe(0);
    expect(at(6 * 350)).toBe(48);
    expect(at(6 * 100)).toBe(48);
    expect(at(6 * 625)).toBe(24);
    expect(at(6 * 350, 5)).toBe(96);
    expect(at(6 * 350)).toBeLessThan(simonRoundScore({ level: 1, round: 6, length: 6, streak: 1, inputMs: 0 }).base / 2);
    // A single-button round has no speed bonus at all.
    expect(simonRoundScore({ level: 1, round: 1, length: 1, streak: 1, inputMs: 10 }).speedBonus).toBe(0);
  });

  it("accumulates score and combo over a game and matches the per-round formula", () => {
    const g = game(2);
    let expected = 0;
    for (let round = 1; round <= 6; round++) {
      playRound(g, 500);
      expected += simonRoundScore({ level: 2, round, length: round, inputMs: round * 500, streak: round }).points;
      expect(g.score).toBe(expected);
      expect(g.combo).toBe(round);
    }
    expect(g.stats()).toMatchObject({ comboMultiplier: 2, maxCombo: 6, correctPresses: 21 });
    const fx = fxTypes(g.drainFx());
    expect(fx.filter((f) => f === "roundComplete")).toHaveLength(6);
    // Combo tiers reached at 2, 3 and 5 rounds in a row; round 5 is a milestone.
    expect(fx.filter((f) => f === "combo")).toHaveLength(3);
    expect(fx.filter((f) => f === "milestone")).toHaveLength(1);
  });

  it("tracks reaction times: average, fastest, watch and input time", () => {
    const g = game();
    toTurn(g);
    g.input("press", answer(g)[0]!, g.t + 600);
    toTurn(g);
    const [a, b] = answer(g);
    g.input("press", a!, g.t + 300);
    g.input("press", b!, g.t + 150);
    expect(g.stats()).toMatchObject({ avgReactionMs: 350, fastestReactionMs: 150, correctPresses: 3, inputMs: 1050 });
    const t1 = simonRoundTiming(1, 1);
    const t2 = simonRoundTiming(1, 2);
    expect(g.stats().watchMs).toBe(
      SIMON_TIMING.leadInMs + t1.flashMs + t1.inputDelayMs + SIMON_TIMING.leadInMs + 2 * t2.flashMs + t2.gapMs + t2.inputDelayMs,
    );
  });

  it("counts a victory from the configured number of rounds", () => {
    expect(playRounds(game(), SIMON_VICTORY_ROUNDS - 1).stats().victory).toBe(false);
    expect(playRounds(game(), SIMON_VICTORY_ROUNDS).stats().victory).toBe(true);
  });
});

describe("modes", () => {
  it("Time Attack: the budget runs while watching and repeating, rounds add time, mistakes cost time", () => {
    const g = game(3, "timeAttack");
    const cfg = SIMON_MODES.timeAttack;
    expect(g.timeLeftMs).toBe(cfg.totalTimeMs);
    g.advance(SIMON_TIMING.introMs);
    expect(g.timeLeftMs).toBe(cfg.totalTimeMs); // the intro is free
    toTurn(g);
    const watched = g.t - SIMON_TIMING.introMs;
    expect(g.timeLeftMs).toBe(cfg.totalTimeMs - watched);
    g.input("press", answer(g)[0]!, g.t + 400);
    expect(g.timeLeftMs).toBe(cfg.totalTimeMs - watched - 400 + cfg.roundTimeBonusMs);
    // The pause between rounds doesn't drain the budget.
    const left = g.timeLeftMs!;
    g.advance(g.phaseEndsAt);
    expect(g.timeLeftMs).toBe(left);

    // A mistake costs time and combo, but the same round is shown again (nothing is added).
    toTurn(g);
    const before = g.timeLeftMs!;
    g.input("press", wrongButton(g), g.t + 200);
    expect(g).toMatchObject({ over: false, phase: "wrong", mistakes: 1, combo: 0, round: 2 });
    expect(g.timeLeftMs).toBe(before - 200 - cfg.mistakeTimePenaltyMs);
    g.advance(g.phaseEndsAt);
    expect(g).toMatchObject({ phase: "watch", round: 2, inputIndex: 0 });
    expect(g.sequence.length).toBe(2);
    playRound(g);
    expect(g.roundsCompleted).toBe(2);
  });

  it("Time Attack ends exactly when the budget runs out, even without input", () => {
    const g = game(1, "timeAttack");
    toTurn(g);
    const left = g.timeLeftMs!;
    const t = g.t;
    g.advance(t + left - 1);
    expect(g.over).toBe(false);
    g.advance(t + left + 5_000);
    expect(g).toMatchObject({ over: true, endReason: "timeUp", timeLeftMs: 0 });
    expect(g.stats().durationMs).toBe(t + left);
    expect(fxTypes(g.drainFx())).toContain("gameOver");
  });

  it("Time Attack: a mistake that eats the remaining time ends the game", () => {
    const g = game(1, "timeAttack");
    toTurn(g);
    g.advance(g.t + g.timeLeftMs! - 3_000);
    g.input("press", wrongButton(g), g.t + 100);
    expect(g).toMatchObject({ over: true, endReason: "timeUp", timeLeftMs: 0 });
  });

  it("Survival: three lives, a mistake replays the round, the third one ends the game", () => {
    const g = playRounds(game(1, "survival"), 2);
    expect(g.livesLeft).toBe(3);
    for (const lives of [2, 1]) {
      toTurn(g);
      g.input("press", wrongButton(g), g.t + 300);
      expect(g).toMatchObject({ over: false, phase: "wrong", livesLeft: lives, round: 3, combo: 0 });
    }
    playRound(g);
    expect(g).toMatchObject({ roundsCompleted: 3, combo: 1 });
    toTurn(g);
    g.input("press", wrongButton(g), g.t + 300);
    expect(g).toMatchObject({ over: true, endReason: "mistake", livesLeft: 0, mistakes: 3 });
  });

  it("Reverse: the sequence must be repeated backwards", () => {
    const g = playRounds(game(1, "reverse"), 3);
    toTurn(g);
    // Keep going until the shown order and the reversed one start with different buttons.
    while (g.sequence.at(0) === g.sequence.at(g.round - 1)) { playRound(g); toTurn(g); }
    const seq = g.sequence.values.slice(0, g.round);
    expect(answer(g)).toEqual([...seq].reverse());
    // Pressing it in the shown order fails.
    g.input("press", seq[0]!, g.t + 300);
    expect(g).toMatchObject({ over: true, endReason: "mistake" });
  });
});

describe("pause and resume", () => {
  it("a resume during the demonstration restarts it for the same round", () => {
    const g = playRounds(game(3), 3);
    g.advance(g.phaseEndsAt);
    expect(g).toMatchObject({ phase: "watch", round: 4 });
    const { flashMs, gapMs } = simonRoundTiming(3, 4);
    // Paused in the middle of the second flash (the game clock stands still while paused).
    g.advance(g.phaseStartedAt + SIMON_TIMING.leadInMs + flashMs + gapMs + 50);
    expect(g.demoIndex).toBe(2);
    g.drainFx();
    const pausedAt = g.t;
    expect(g.input("resume", 0, pausedAt)).toBe(true);
    expect(g).toMatchObject({ phase: "watch", round: 4, demoIndex: 0, demoButton: null, phaseStartedAt: pausedAt, pauses: 1 });
    expect(g.sequence.length).toBe(4);
    // The whole round is shown again from its first button.
    toTurn(g);
    const flashes = g.drainFx().filter((f): f is Extract<SimonFx, { type: "flash" }> => f.type === "flash");
    expect(flashes.map((f) => f.button)).toEqual(simonSequence(SEED, 4, 4));
    playRound(g);
    expect(g.roundsCompleted).toBe(4);
  });

  it("a resume during the player's turn keeps the progress and replays nothing", () => {
    const g = playRounds(game(3), 2);
    toTurn(g);
    g.input("press", answer(g)[0]!, g.t + 300);
    const left = g.responseLeftMs;
    g.drainFx();
    expect(g.input("resume", 0, g.t)).toBe(true);
    expect(g).toMatchObject({ phase: "repeat", inputIndex: 1, responseLeftMs: left });
    expect(g.drainFx()).toEqual([]);
    g.input("press", answer(g)[1]!, g.t + 300);
    g.input("press", answer(g)[2]!, g.t + 300);
    expect(g.roundsCompleted).toBe(3);
  });

  it("Time Attack gives back the time of an interrupted demonstration", () => {
    const g = game(1, "timeAttack");
    g.advance(SIMON_TIMING.introMs + 500);
    expect(g.timeLeftMs).toBe(60_000 - 500);
    g.input("resume", 0, g.t);
    expect(g.timeLeftMs).toBe(60_000);
    expect(g.phaseStartedAt).toBe(g.t);
  });
});

describe("replay", () => {
  const settings = (g: SimonGame) => ({ seed: SEED, difficulty: g.settings.difficulty, mode: g.settings.mode });

  it("round-trips the event log through the codec", () => {
    const g = playRounds(game(5), 4);
    g.input("resume", 0, g.t + 10);
    g.input("quit", 0, g.t + 2000);
    const encoded = simonEventCodec.encode(g.events);
    expect(encoded).toMatch(simonEventCodec.alphabet);
    expect(simonEventCodec.decode(encoded)).toEqual(g.events);
    expect(simonEventCodec.decode("")).toEqual([]);
    for (const bad of ["x0:1", "p:1", "p0", "p0:", "p00:1", "P0:1"]) expect(() => simonEventCodec.decode(bad)).toThrow();
  });

  it.each(SIMON_PLAYABLE_MODES.flatMap((mode) => [1, 3, 5].map((level) => [mode, level] as const)))(
    "reproduces a finished %s game on level %i exactly",
    (mode, level) => {
      const g = playRounds(game(level, mode), 7, 350);
      toTurn(g);
      g.input("press", wrongButton(g), g.t + 300);
      if (!g.over) { // forgiving modes: play on, then stop
        playRounds(g, 2, 350);
        g.input("resume", 0, g.t + 40);
        g.input("quit", 0, g.t + 500);
      }
      expect(g.over).toBe(true);
      const stats = g.stats();
      expect(replaySimon(settings(g), simonEventCodec.decode(simonEventCodec.encode(g.events)), stats.durationMs)).toEqual(stats);
    },
  );

  it("replays a game that ended by a timer after the last input", () => {
    const g = playRounds(game(3), 4);
    toTurn(g);
    g.advance(g.t + 60_000);
    expect(g).toMatchObject({ over: true, endReason: "timeout" });
    const stats = g.stats();
    expect(replaySimon(settings(g), g.events, stats.durationMs)).toEqual(stats);
    // Stopped a moment earlier the game is not over yet.
    expect(replaySimon(settings(g), g.events, stats.durationMs - 1).over).toBe(false);
  });

  it("rejects logs the rules don't allow", () => {
    const seq = simonSequence(SEED, 4, 3);
    const s = { seed: SEED, difficulty: 1, mode: "classic" as const };
    // A press while the first demonstration is still running.
    expect(() => replaySimon(s, [{ t: 1000, action: "press", button: seq[0]! }], 5000)).toThrow(/not allowed/);
    // Anything after the game ended.
    const g = toTurn(game());
    g.input("press", wrongButton(g), g.t + 300);
    expect(() => replaySimon(s, [...g.events, { t: g.t + 500, action: "press", button: 0 }], g.t + 1000)).toThrow(/not allowed/);
    // A bounced double tap.
    const h = toTurn(playRounds(game(), 1));
    const t = h.t + 300;
    expect(() => replaySimon(s, [...h.events, { t, action: "press", button: seq[0]! }, { t: t + 10, action: "press", button: seq[1]! }], t + 100)).toThrow(/not allowed/);
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    SIMON_SAYS_ACHIEVEMENTS
      .filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals }))
      .map((a) => a.code);

  it("defines the eleven medals with unique codes", () => {
    expect(SIMON_SAYS_ACHIEVEMENTS.map((a) => a.code)).toEqual([
      "first_sequence", "memory_starter", "memory_master", "memory_expert", "perfect_memory", "combo_master",
      "speed_demon", "unstoppable", "simon_champion", "time_attack_hero", "six_colors",
    ]);
  });

  it("unlocks by rounds, streak, speed, mode score and six buttons", () => {
    expect(unlocked({ roundsCompleted: 0 })).toEqual([]);
    expect(unlocked({ roundsCompleted: 1, buttons: 4 })).toEqual(["first_sequence"]);
    expect(unlocked({ roundsCompleted: 5, maxCombo: 5, buttons: 4 })).toEqual(["first_sequence", "memory_starter"]);
    expect(unlocked({ roundsCompleted: 10, maxCombo: 10, avgReactionMs: 600, buttons: 4 }))
      .toEqual(["first_sequence", "memory_starter", "memory_master", "perfect_memory"]);
    // Ten rounds with mistakes in between (Survival / Time Attack) are not a perfect run.
    expect(unlocked({ roundsCompleted: 10, maxCombo: 6, buttons: 4 })).not.toContain("perfect_memory");
    expect(unlocked({ roundsCompleted: 25, maxCombo: 25, buttons: 4 }))
      .toEqual(expect.arrayContaining(["memory_expert", "combo_master", "unstoppable"]));
    expect(unlocked({ roundsCompleted: 8, avgReactionMs: SIMON_ACHIEVEMENT_RULES.speedReactionMs, buttons: 4 })).toContain("speed_demon");
    expect(unlocked({ roundsCompleted: 7, avgReactionMs: 200, buttons: 4 })).not.toContain("speed_demon");
    expect(unlocked({ roundsCompleted: 1, buttons: 6 })).toContain("six_colors");
    expect(unlocked({ roundsCompleted: 0, buttons: 6 })).not.toContain("six_colors");
    expect(unlocked({ mode: "classic", score: 25_000 })).toContain("simon_champion");
    expect(unlocked({ mode: "classic", score: 24_999 })).toEqual([]);
    expect(unlocked({ mode: "timeAttack", score: 25_000 })).toEqual(["time_attack_hero"]);
    expect(unlocked({ mode: "timeAttack", score: 7_999 })).toEqual([]);
  });

  it("reports progress from lifetime totals", () => {
    const byCode = Object.fromEntries(SIMON_SAYS_ACHIEVEMENTS.map((a) => [a.code, a]));
    expect(byCode.memory_master!.progress!({ maxRounds: 7 })).toEqual({ current: 7, target: 10 });
    expect(byCode.combo_master!.progress!({ maxCombo: 30 })).toEqual({ current: 20, target: 20 });
    expect(byCode.simon_champion!.progress!({ bestClassicScore: 2500 })).toEqual({ current: 2500, target: 25_000 });
  });
});
