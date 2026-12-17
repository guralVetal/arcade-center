import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  SIMON_BUTTONS,
  SimonGame,
  replaySimon,
  simonEventCodec,
  simonSequence,
  type SimonMode,
  type SimonSaysResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildSimonResult } from "../../components/games/simon-says/useSimonSays.js";
import { simonButtonForKey } from "../../components/games/simon-says/SimonBoard.js";
import { formatCountdown, simonStatus } from "../../components/games/simon-says/SimonHud.js";
import { DEFAULT_SIMON_SOUND, SimonAudio } from "../../components/games/simon-says/audio.js";
import { SIMON_PREFS_KEY, SimonSaysPage, readSimonPrefs } from "./simon-says.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: { games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() } },
}));

const SEED = 4242;
const SESSION_ID = "99999999-9999-4999-8999-999999999999";
const games = vi.mocked(api.games);

/**
 * The game runs on a clock built from `performance.now()`. The tests let real time flow and add
 * an offset to jump ahead — the engine crosses every phase boundary in order, however big the jump.
 */
let offset = 0;
const realNow = performance.now.bind(performance);
const skip = (ms: number) => { offset += ms; };

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  offset = 0;
  vi.spyOn(performance, "now").mockImplementation(() => realNow() + offset);
  games.myStatistics.mockResolvedValue({ bestScore: 1234, byDifficulty: [] } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "simon-says", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
  games.submitResult.mockImplementation(async (_game, body) => ({
    result: {
      id: 1, gameCode: "simon-says", score: (body as SimonSaysResultInput).claimed.score, level: 1, linesCleared: 0,
      difficulty: 1, durationSeconds: 1, details: {}, createdAt: new Date().toISOString(),
    },
    isPersonalBest: false, previousBest: 0, newAchievements: [],
  }) as never);
});

afterEach(() => { vi.restoreAllMocks(); });

const renderPage = () => render(<MemoryRouter><SimonSaysPage /></MemoryRouter>);
const pad = (i: number) => document.querySelector(`[data-button="${i}"]`) as HTMLElement;
const pads = () => document.querySelectorAll("[data-button]");
const statusIs = (code: string) => document.querySelector(`.ss-status--${code}`) !== null;
const progress = () => document.querySelector(".ss-status__progress b")!.textContent;
const readyScreen = () => screen.getByRole("heading", { name: "Ready?" }).closest(".game-screen") as HTMLElement;
const sideStat = (label: string) => screen.getByText(label, { selector: ".game-stat span" }).nextSibling!.textContent;

/** Menu → Ready → Start. */
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Play/ }));
  fireEvent.click(within(readyScreen()).getByRole("button", { name: /Start/ }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Ready?" })).toBeNull());
};
/** Jumps over the demonstration to the player's turn of `round` (Beginner has no response limit). */
const toTurn = async (round: number) => {
  skip(60_000);
  await waitFor(() => {
    expect(statusIs("repeat")).toBe(true);
    expect(progress()).toBe(`0 / ${round}`);
  });
};
/** One press, far enough from the previous one not to look like a bounced tap. */
const press = (button: number, init: Record<string, unknown> = {}) => {
  skip(300);
  fireEvent.pointerDown(pad(button), init);
};
const playRound = async (round: number, seq = simonSequence(SEED, 4, round)) => {
  await toTurn(round);
  for (const b of seq.slice(0, round)) press(b);
};
const lastPayload = () => games.submitResult.mock.calls.at(-1)![1] as SimonSaysResultInput;
const replayOf = (p: SimonSaysResultInput, difficulty = 1, mode: SimonMode = "classic") =>
  replaySimon({ seed: SEED, difficulty, mode }, simonEventCodec.decode(p.events), p.claimed.durationMs);

describe("SimonSaysPage", () => {
  it("shows the main menu: title, four coloured pads, difficulties, modes, record, rules, sound settings and the HUD", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Simon Says", level: 2 })).toBeInTheDocument();
    expect(pads()).toHaveLength(4);
    SIMON_BUTTONS.slice(0, 4).forEach((b, i) => expect(pad(i)).toHaveAccessibleName(`${b.label} (${b.note})`));
    for (const label of ["Beginner", "Easy", "Medium", "Hard", "Expert", "Classic", "Time Attack", "Survival", "Reverse"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(/Кожен раунд додає один новий елемент/).length).toBeGreaterThan(0);
    for (const label of ["Sound Effects", "Background Music"]) expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
    for (const label of ["Effects Volume", "Music Volume"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    expect(statusIs("ready")).toBe(true);
    expect(await screen.findAllByText("1 234")).not.toHaveLength(0);
    expect(games.myStatistics).toHaveBeenCalledWith("simon-says", "all", 1, undefined, "classic");
  });

  it("Expert draws six pads; the chosen difficulty and mode are remembered", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Expert")[0]!);
    expect(pads()).toHaveLength(6);
    expect(pad(5)).toHaveAccessibleName("Помаранчевий (E5)");
    fireEvent.click(screen.getAllByText("Survival")[0]!);
    expect(readSimonPrefs()).toMatchObject({ difficulty: 5, mode: "survival" });
    await waitFor(() => expect(games.myStatistics).toHaveBeenLastCalledWith("simon-says", "all", 5, undefined, "survival"));
  });

  it("goes Menu → Ready → Watch: starts one session, lights the sequence and blocks input meanwhile", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Play/ }));
    expect(within(readyScreen()).getByText("Classic")).toBeInTheDocument();
    expect(within(readyScreen()).getByText("Beginner")).toBeInTheDocument();
    expect(games.startSession).not.toHaveBeenCalled();
    const startBtn = within(readyScreen()).getByRole("button", { name: /Start/ });
    fireEvent.click(startBtn);
    fireEvent.click(startBtn); // an impatient double click must not start two games
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Ready?" })).toBeNull());
    expect(games.startSession).toHaveBeenCalledTimes(1);
    expect(games.startSession).toHaveBeenCalledWith("simon-says", { difficulty: 1, mode: "classic" });

    // The demonstration: the first button of the sequence lights up; pads are not accepting input.
    const first = simonSequence(SEED, 4, 1)[0]!;
    skip(1300);
    await waitFor(() => expect(pad(first).dataset.state).toBe("lit"));
    expect(statusIs("watch")).toBe(true);
    expect(pad(first)).toHaveAttribute("aria-disabled", "true");
    for (let b = 0; b < 4; b++) fireEvent.pointerDown(pad(b));
    // …and goes dark again before the player's turn.
    await toTurn(1);
    expect(document.querySelectorAll('[data-state="lit"]')).toHaveLength(0);
    expect(pad(first)).toHaveAttribute("aria-disabled", "false");
    expect(sideStat("Mistakes")).toBe("0");
  });

  it("plays a Classic game with the mouse and submits a log the server can replay", async () => {
    renderPage();
    await screen.findAllByText("1 234"); // the record has loaded
    await start();
    const seq = simonSequence(SEED, 4, 4);

    await toTurn(1);
    press(seq[0]!);
    expect(await screen.findByText("Round 1 Complete!")).toBeInTheDocument();
    expect(statusIs("roundComplete")).toBe(true);
    expect(sideStat("Score")).toBe("110");

    // Round 2: the progress counter follows every correct press.
    await toTurn(2);
    press(seq[0]!);
    expect(progress()).toBe("1 / 2");
    expect(pad(seq[0]!).dataset.state).toBe("pressed");
    press(seq[1]!);
    expect(await screen.findByText("Round 2 Complete!")).toBeInTheDocument();
    expect(screen.getByLabelText("Множник комбо ×1.2")).toBeInTheDocument();
    await playRound(3, seq);

    // Round 4: a wrong button ends a Classic game.
    await toTurn(4);
    press(seq[0]!);
    const wrong = (seq[1]! + 1) % 4;
    press(wrong);
    expect(await screen.findByRole("heading", { name: "Game Over" })).toBeInTheDocument();
    expect(pad(wrong).dataset.state).toBe("wrong");
    expect(pad(seq[1]!).dataset.state).toBe("expected");
    await waitFor(() => expect(screen.getByText("Результат збережено")).toBeInTheDocument());

    expect(games.submitResult).toHaveBeenCalledTimes(1);
    const payload = lastPayload();
    expect(payload).toMatchObject({ sessionId: SESSION_ID, claimed: { level: 4, roundsCompleted: 3, maxSequence: 3, mistakes: 1, maxCombo: 3, correctPresses: 7, victory: false } });
    expect(payload.claimed.avgReactionMs).toBeGreaterThan(0);
    expect(replayOf(payload)).toMatchObject(payload.claimed);
    // The finished game takes no more input.
    press(seq[0]!);
    expect(games.submitResult).toHaveBeenCalledTimes(1);
    // 449 points don't beat the stored record of 1 234.
    expect(screen.queryByText(/Новий рекорд/)).toBeNull();

    // Play Again starts a fresh session.
    fireEvent.click(screen.getByRole("button", { name: /Play Again/ }));
    await waitFor(() => expect(games.startSession).toHaveBeenCalledTimes(2));
    await toTurn(1);
    expect(sideStat("Score")).toBe("0");
  });

  it("announces a new record only against the stored one, even when the game started before it loaded", async () => {
    let resolveStats!: (v: unknown) => void;
    games.myStatistics.mockReturnValue(new Promise((r) => { resolveStats = r; }) as never);
    renderPage();
    await start();
    resolveStats({ bestScore: 50, byDifficulty: [] });
    await playRound(1);
    await toTurn(2);
    press((simonSequence(SEED, 4, 2)[0]! + 1) % 4);
    expect(await screen.findByText(/Новий рекорд!/)).toBeInTheDocument();
    expect(screen.getByText("Найкращий результат: 110")).toBeInTheDocument();
  });

  it("a touch tap counts once (the ghost click after it is ignored)", async () => {
    renderPage();
    await start();
    const seq = simonSequence(SEED, 4, 2);
    await playRound(1, seq);
    await toTurn(2);
    press(seq[0]!, { pointerType: "touch" });
    // The browser's synthetic click that follows a tap, well after the bounce window.
    skip(300);
    fireEvent.click(pad(seq[0]!), { detail: 1 });
    expect(progress()).toBe("1 / 2");
    expect(sideStat("Mistakes")).toBe("0");
    press(seq[1]!, { pointerType: "touch" });
    expect(await screen.findByText("Round 2 Complete!")).toBeInTheDocument();
  });

  it("is playable from the keyboard: digits and positional letters; a held key doesn't repeat", async () => {
    renderPage();
    await start();
    const seq = simonSequence(SEED, 4, 3);
    const LETTERS = ["KeyQ", "KeyW", "KeyA", "KeyS"];
    await toTurn(1);
    skip(300);
    fireEvent.keyDown(window, { code: `Digit${seq[0]! + 1}` });
    expect(await screen.findByText("Round 1 Complete!")).toBeInTheDocument();
    await toTurn(2);
    skip(300);
    fireEvent.keyDown(window, { code: LETTERS[seq[0]!] });
    skip(300);
    fireEvent.keyDown(window, { code: LETTERS[seq[0]!], repeat: true });
    expect(progress()).toBe("1 / 2");
    // A focused pad activated with Enter / Space arrives as a keyboard click (detail 0).
    skip(300);
    fireEvent.click(pad(seq[1]!), { detail: 0 });
    expect(await screen.findByText("Round 2 Complete!")).toBeInTheDocument();
    expect(sideStat("Mistakes")).toBe("0");

    expect(simonButtonForKey("Digit4", 4)).toBe(3);
    expect(simonButtonForKey("Digit5", 4)).toBeNull();
    expect(simonButtonForKey("Numpad6", 6)).toBe(5);
    expect(simonButtonForKey("KeyD", 6)).toBe(5);
    expect(simonButtonForKey("KeyD", 4)).toBeNull();
    expect(simonButtonForKey("ArrowUp", 4)).toBeNull();
  });

  it("pauses with Continue / Restart / Main Menu / Sound Settings; input is ignored and the round restarts on resume", async () => {
    renderPage();
    await start();
    const seq = simonSequence(SEED, 4, 2);
    await playRound(1, seq);
    await toTurn(2);
    press(seq[0]!);
    fireEvent.keyDown(window, { code: "Escape" });
    const menu = (await screen.findByRole("heading", { name: "Пауза" })).closest(".game-screen") as HTMLElement;
    for (const name of [/Continue/, /Restart/, /Main Menu/, /Завершити й зберегти/]) expect(within(menu).getByRole("button", { name })).toBeInTheDocument();
    expect(within(menu).getByLabelText("Sound Effects")).toBeInTheDocument();
    expect(statusIs("paused")).toBe(true);
    // The game clock stands still and presses do nothing.
    skip(600_000);
    press(seq[1]!);
    expect(progress()).toBe("1 / 2");
    fireEvent.click(within(menu).getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Пауза" })).toBeNull());
    // The player's turn goes on where it was.
    expect(progress()).toBe("1 / 2");
    press(seq[1]!);
    expect(await screen.findByText("Round 2 Complete!")).toBeInTheDocument();

    // Paused during the demonstration: after Continue the same round is shown again from the start.
    skip(1500);
    await waitFor(() => expect(statusIs("watch")).toBe(true));
    fireEvent.keyDown(window, { code: "KeyP" });
    await screen.findByRole("heading", { name: "Пауза" });
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(statusIs("watch")).toBe(true));
    expect(document.querySelectorAll('[data-state="lit"]')).toHaveLength(0);
    await playRound(3, simonSequence(SEED, 4, 3));
    expect(await screen.findByText("Round 3 Complete!")).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();
  });

  it("pauses by itself when the tab loses focus", async () => {
    renderPage();
    await start();
    await toTurn(1);
    fireEvent.blur(window);
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    skip(3_600_000);
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(statusIs("repeat")).toBe(true));
    expect(sideStat("Game Time")).not.toBe("60:00");
  });

  it("leaving to the menu submits nothing; ending from the pause menu saves the result once", async () => {
    renderPage();
    await start();
    await playRound(1);
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Main Menu/ }));
    expect(await screen.findByRole("heading", { name: "Simon Says", level: 2 })).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();

    await start();
    await playRound(1);
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Завершити й зберегти/ }));
    expect(await screen.findByRole("heading", { name: "Гру завершено" })).toBeInTheDocument();
    await waitFor(() => expect(games.submitResult).toHaveBeenCalledTimes(1));
    const payload = lastPayload();
    expect(payload.claimed).toMatchObject({ roundsCompleted: 1, mistakes: 0 });
    expect(replayOf(payload)).toMatchObject({ ...payload.claimed, endReason: "quit" });
  });

  it("Time Attack shows the countdown, forgives mistakes and ends when the time is up", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Time Attack")[0]!);
    expect(screen.getByRole("timer")).toHaveTextContent("1:00.0");
    await start();
    expect(games.startSession).toHaveBeenCalledWith("simon-says", { difficulty: 1, mode: "timeAttack" });
    const seq = simonSequence(SEED, 4, 2);
    skip(4000);
    await waitFor(() => expect(statusIs("repeat")).toBe(true));
    press(seq[0]!);
    expect(await screen.findByText("Round 1 Complete!")).toBeInTheDocument();
    skip(5000);
    await waitFor(() => { expect(statusIs("repeat")).toBe(true); expect(progress()).toBe("0 / 2"); });
    press((seq[0]! + 1) % 4);
    // A mistake costs time, not the game: the same round is shown again.
    expect(await screen.findByText("Wrong!")).toBeInTheDocument();
    expect(sideStat("Mistakes")).toBe("1");
    expect(screen.queryByRole("heading", { name: /Game Over|Time's Up/ })).toBeNull();

    skip(120_000);
    expect(await screen.findByRole("heading", { name: "Time's Up!" })).toBeInTheDocument();
    await waitFor(() => expect(games.submitResult).toHaveBeenCalledTimes(1));
    const payload = lastPayload();
    expect(payload.claimed).toMatchObject({ roundsCompleted: 1, mistakes: 1 });
    expect(replayOf(payload, 1, "timeAttack")).toMatchObject({ ...payload.claimed, endReason: "timeUp", timeLeftMs: 0 });
  });

  it("sound settings are applied and stored", () => {
    const setSettings = vi.spyOn(SimonAudio.prototype, "setSettings");
    renderPage();
    expect(setSettings).toHaveBeenLastCalledWith(DEFAULT_SIMON_SOUND);
    const sfx = screen.getByRole("button", { name: "Звукові ефекти" });
    expect(sfx).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(sfx);
    expect(sfx).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getAllByLabelText("Background Music")[0]!);
    expect(setSettings).toHaveBeenLastCalledWith({ ...DEFAULT_SIMON_SOUND, sfxOn: false, musicOn: true });
    expect(JSON.parse(localStorage.getItem(SIMON_PREFS_KEY)!)).toMatchObject({ sound: { sfxOn: false, musicOn: true } });
    expect(readSimonPrefs().sound).toMatchObject({ sfxOn: false, musicOn: true });
  });

  it("falls back to defaults for broken stored preferences", () => {
    localStorage.setItem(SIMON_PREFS_KEY, JSON.stringify({ difficulty: 42, mode: "challenge", sound: { sfxVolume: 7 } }));
    expect(readSimonPrefs()).toEqual({ difficulty: 5, mode: "classic", sound: DEFAULT_SIMON_SOUND });
    localStorage.setItem(SIMON_PREFS_KEY, "{oops");
    expect(readSimonPrefs()).toMatchObject({ difficulty: 1, mode: "classic" });
  });
});

describe("Simon Says view helpers", () => {
  const toTurnOf = (g: SimonGame) => { while (!g.over && g.phase !== "repeat") g.advance(g.phaseEndsAt); return g; };

  it("maps the engine phases to the status shown to the player", () => {
    const g = new SimonGame({ seed: SEED, difficulty: 1, mode: "survival" });
    expect(simonStatus(null, "idle")).toBe("ready");
    expect(simonStatus(g, "running")).toBe("ready");
    g.advance(1300);
    expect(simonStatus(g, "running")).toBe("watch");
    expect(simonStatus(g, "paused")).toBe("paused");
    toTurnOf(g);
    expect(simonStatus(g, "running")).toBe("repeat");
    g.input("press", g.sequence.at(0)!, g.t + 300);
    expect(simonStatus(g, "running")).toBe("roundComplete");
    toTurnOf(g);
    g.input("press", g.sequence.at(0)!, g.t + 300);
    expect(simonStatus(g, "running")).toBe("correct");
    g.input("press", (g.sequence.at(1)! + 1) % 4, g.t + 300);
    expect(simonStatus(g, "running")).toBe("wrong");
    g.input("quit", 0, g.t + 10);
    expect(simonStatus(g, "over")).toBe("over");
  });

  it("formats the countdown and builds the result payload from the engine", () => {
    expect(formatCountdown(60_000)).toBe("1:00.0");
    expect(formatCountdown(9_950)).toBe("0:10.0");
    expect(formatCountdown(4_210)).toBe("0:04.3");
    expect(formatCountdown(-5)).toBe("0:00.0");
    const g = toTurnOf(new SimonGame({ seed: SEED, difficulty: 3, mode: "classic" }));
    g.input("press", g.sequence.at(0)!, g.t + 400);
    g.input("quit", 0, g.t + 100);
    const payload = buildSimonResult(g, SESSION_ID);
    expect(payload.claimed).toMatchObject({ roundsCompleted: 1, correctPresses: 1, avgReactionMs: 400, fastestReactionMs: 400, score: g.score });
    expect(replaySimon({ seed: SEED, difficulty: 3, mode: "classic" }, simonEventCodec.decode(payload.events), payload.claimed.durationMs))
      .toMatchObject(payload.claimed);
  });
});

describe("SimonAudio", () => {
  /** A minimal Web Audio stand-in that records what was scheduled. */
  class FakeParam {
    value = 0;
    setValueAtTime = vi.fn();
    exponentialRampToValueAtTime = vi.fn();
    setTargetAtTime = vi.fn();
    cancelScheduledValues = vi.fn();
  }
  const oscillators: { type: string; freq: number; stop: ReturnType<typeof vi.fn> }[] = [];
  class FakeContext {
    currentTime = 0;
    destination = {};
    createGain() { return { gain: new FakeParam(), connect(target: unknown) { return target; } }; }
    createOscillator() {
      const o = {
        type: "sine", freq: 0, stop: vi.fn(), start: vi.fn(), connect(target: unknown) { return target; },
        frequency: { setValueAtTime: (f: number) => { o.freq = f; }, exponentialRampToValueAtTime: vi.fn(), set value(f: number) { o.freq = f; } },
      };
      oscillators.push(o);
      return o;
    }
    resume = vi.fn();
    close = vi.fn();
  }
  const w = window as unknown as { AudioContext?: unknown };

  beforeEach(() => { oscillators.length = 0; w.AudioContext = FakeContext; });
  afterEach(() => { delete w.AudioContext; });

  it("stays silent until unlocked by a user gesture", () => {
    const audio = new SimonAudio();
    audio.buttonTone(0, 400, true);
    audio.play("start");
    expect(oscillators).toHaveLength(0);
    expect(audio.unlocked).toBe(false);
    audio.unlock();
    expect(audio.unlocked).toBe(true);
    audio.buttonTone(0, 400, true);
    expect(oscillators.length).toBeGreaterThan(0);
  });

  it("gives every button its own tone and cuts the previous one (monophonic)", () => {
    const audio = new SimonAudio();
    audio.unlock();
    const fundamentals = SIMON_BUTTONS.map((b) => {
      const from = oscillators.length;
      audio.buttonTone(b.id, 300, true);
      return oscillators[from]!.freq;
    });
    expect(fundamentals).toEqual(SIMON_BUTTONS.map((b) => b.frequency));
    expect(new Set(fundamentals).size).toBe(6);
    // Starting the second tone stopped the first one early (a second, earlier `stop`).
    expect(oscillators[0]!.stop.mock.calls.length).toBe(2);
    // A press sounds different from the demonstration of the same button.
    const from = oscillators.length;
    audio.buttonTone(0, 200, false);
    expect(oscillators[from]!.type).toBe("triangle");
    expect(oscillators[0]!.type).toBe("sine");
  });

  it("respects Sound Effects off and plays every game effect when on", () => {
    const audio = new SimonAudio();
    audio.unlock();
    audio.setSettings({ ...DEFAULT_SIMON_SOUND, sfxOn: false });
    audio.buttonTone(1, 300, true);
    audio.play("wrong");
    expect(oscillators).toHaveLength(0);
    audio.setSettings(DEFAULT_SIMON_SOUND);
    for (const id of ["start", "roundComplete", "wrong", "combo", "milestone", "gameOver", "timeUp", "newRecord", "levelUp"] as const) {
      const before = oscillators.length;
      audio.play(id);
      expect(oscillators.length).toBeGreaterThan(before);
    }
  });

  it("plays music only while the game runs and music is on; dispose releases everything", () => {
    vi.useFakeTimers();
    const audio = new SimonAudio();
    audio.unlock();
    audio.setPlaying(true);
    expect(oscillators).toHaveLength(0); // music is off by default
    audio.setSettings({ ...DEFAULT_SIMON_SOUND, musicOn: true });
    const playing = oscillators.length;
    expect(playing).toBeGreaterThan(0);
    // The bass sits two octaves below the lowest button tone.
    expect(Math.max(...oscillators.map((o) => o.freq))).toBeLessThan(SIMON_BUTTONS[0]!.frequency / 2);
    audio.setPlaying(false);
    vi.advanceTimersByTime(5000);
    expect(oscillators).toHaveLength(playing);
    audio.dispose();
    expect(audio.unlocked).toBe(false);
    audio.play("start");
    expect(oscillators).toHaveLength(playing);
    vi.useRealTimers();
  });
});
