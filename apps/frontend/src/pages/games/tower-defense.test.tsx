import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  TowerDefenseGame,
  TowerDefenseResultInput,
  playTowerDefense,
  replayTowerDefense,
  tdEventCodec,
  type GameResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildTdResult } from "../../components/games/tower-defense/useTowerDefense.js";
import { DEFAULT_SOUND, TdAudio } from "../../components/games/tower-defense/audio.js";
import { TD_PREFS_KEY, TowerDefensePage, readTdPrefs } from "./tower-defense.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: {
    games: {
      startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn(), activeSession: vi.fn(), saveProgress: vi.fn(), abandonSession: vi.fn(),
    },
  },
}));

const SEED = 1337;
const SESSION_ID = "99999999-9999-4999-8999-999999999999";
const games = vi.mocked(api.games);

beforeAll(() => {
  // jsdom has no canvas: the renderer then simply draws nothing.
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  // jsdom has no PointerEvent: without it pointer coordinates would be lost.
  if (!("PointerEvent" in window)) {
    class PointerEventPolyfill extends MouseEvent {
      pointerType: string;
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? "mouse";
        this.pointerId = init.pointerId ?? 1;
      }
    }
    (window as unknown as { PointerEvent: unknown }).PointerEvent = PointerEventPolyfill;
  }
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  games.myStatistics.mockResolvedValue({ bestScore: 54_321, byDifficulty: [] } as never);
  games.activeSession.mockResolvedValue(null);
  games.saveProgress.mockResolvedValue({ savedAt: new Date().toISOString(), summary: {} });
  games.abandonSession.mockResolvedValue({ abandoned: 1 });
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "tower-defense", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
});

const renderPage = () => render(<MemoryRouter><TowerDefensePage /></MemoryRouter>);
const start = async () => {
  await waitFor(() => expect(screen.getByRole("button", { name: /Грати/ })).not.toHaveClass("ant-btn-loading"));
  fireEvent.click(screen.getByRole("button", { name: /Грати/ }));
  await waitFor(() => expect(screen.queryByText("🏰 Захист вежі")).toBeNull());
};
const gold = () => screen.getByText(/^🪙 [\d\s ]+$/, { selector: ".td-hud__gold b" }).textContent!;

describe("TowerDefensePage", () => {
  it("shows the start screen with modes, difficulties, maps, record, the map canvas and HUD", async () => {
    renderPage();
    expect(screen.getByText("🏰 Захист вежі")).toBeInTheDocument();
    expect(screen.getByText("Побудуй оборону, зупини хвилі ворогів і захисти свою базу!")).toBeInTheDocument();
    expect(screen.getByLabelText("Карта Зелена долина")).toBeInTheDocument();
    expect(screen.getByLabelText("Стан гри")).toBeInTheDocument();
    for (const label of ["Classic", "Endless", "Challenge", "Easy", "Normal", "Hard"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    // Upcoming maps are announced but locked.
    expect(screen.getAllByRole("radio", { name: /Пустельний каньйон/ })[0]).toBeDisabled();
    expect(await screen.findAllByText("54 321")).not.toHaveLength(0);
    expect(games.myStatistics).toHaveBeenCalledWith("tower-defense", "all", 2, undefined, "classic");
    expect(games.activeSession).toHaveBeenCalledWith("tower-defense");
    // Six towers in the shop.
    expect(within(screen.getByRole("radiogroup", { name: "Вежі" })).getAllByRole("radio")).toHaveLength(6);
  });

  it("starts a server session with the chosen mode and difficulty, builds, starts a wave, pauses", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Hard")[0]!);
    fireEvent.click(screen.getAllByText("Endless")[0]!);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("tower-defense", { mode: "endless", difficulty: "hard", mapId: "green-valley" });
    expect(screen.getAllByText("Гра триває").length).toBeGreaterThan(0);
    expect(gold()).toBe("🪙 250");

    // 1 = Archer, then a click on grass cell (2,1) — the canvas is 960 × 576 world px at scale 1.
    act(() => { fireEvent.keyDown(window, { code: "Digit1" }); });
    expect(screen.getAllByRole("radio", { name: /Лучник/ })[0]).toHaveAttribute("aria-checked", "true");
    const canvas = screen.getByLabelText("Карта Зелена долина");
    act(() => { fireEvent.pointerDown(canvas, { clientX: 120, clientY: 72, pointerType: "mouse" }); });
    await waitFor(() => expect(gold()).toBe("🪙 190"));
    // Clicking the road is refused.
    act(() => { fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, pointerType: "mouse" }); });
    expect(gold()).toBe("🪙 190");

    // Escape drops the build tool; a click on the tower opens its panel.
    act(() => { fireEvent.keyDown(window, { code: "Escape" }); });
    act(() => { fireEvent.pointerDown(canvas, { clientX: 120, clientY: 72, pointerType: "mouse" }); });
    expect(await screen.findByLabelText("Вежа Лучник")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upgrade за 55 золота/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Upgrade за 55 золота/ }));
    await waitFor(() => expect(gold()).toBe("🪙 135"));
    expect(screen.getByText(/рівень 2\/3/)).toBeInTheDocument();

    act(() => { fireEvent.keyDown(window, { code: "Space" }); });
    await waitFor(() => expect(screen.getByText("1", { selector: ".td-hud__item b" })).toBeInTheDocument());

    act(() => { fireEvent.keyDown(window, { code: "Escape" }); }); // closes the tower panel
    act(() => { fireEvent.keyDown(window, { code: "Escape" }); }); // pauses
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    await waitFor(() => expect(games.saveProgress).toHaveBeenCalled());
    const body = games.saveProgress.mock.calls.at(-1)![1];
    expect(body.sessionId).toBe(SESSION_ID);
    expect(tdEventCodec.decode(body.events).map((e) => e.action)).toEqual(["build", "upgrade", "wave"]);

    fireEvent.click(screen.getByRole("button", { name: /Головне меню/ }));
    expect(await screen.findByText("🏰 Захист вежі")).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(TD_PREFS_KEY)!)).toMatchObject({ v: 1, options: { mode: "endless", difficulty: "hard" } });
  });

  it("offers to continue an unfinished game and rebuilds it from the saved log", async () => {
    const g = new TowerDefenseGame({ seed: SEED, mode: "classic", difficulty: "normal", mapId: "green-valley" });
    g.input("build", 0, 3, 22);
    g.input("wave", 1000);
    g.advance(6000);
    games.activeSession.mockResolvedValue({
      sessionId: SESSION_ID, gameCode: "tower-defense", seed: SEED, startedAt: new Date().toISOString(),
      settings: { mode: "classic", difficulty: "normal", mapId: "green-valley" },
      progress: { events: tdEventCodec.encode(g.events), elapsedMs: 6000, summary: { wave: 1, lives: 20, gold: g.gold, score: 0 }, updatedAt: new Date().toISOString() },
    });
    renderPage();
    expect(await screen.findByText("У вас є незавершена партія")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Продовжити гру/ }));
    // A restored game starts paused, with the gold and towers the log produces.
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    expect(gold()).toBe(`🪙 ${g.gold}`);
    expect(games.startSession).not.toHaveBeenCalled();
  });

  it("builds a result payload the server schema accepts and the replay reproduces", () => {
    const g = playTowerDefense({ seed: SEED, mode: "classic", difficulty: "normal", mapId: "green-valley" }, { speed: 3, maxWaves: 5 });
    const payload = buildTdResult(g, SESSION_ID);
    expect(TowerDefenseResultInput.parse(payload)).toEqual(payload);
    const replayed = replayTowerDefense(g.settings, tdEventCodec.decode(payload.events), payload.claimed.durationMs);
    expect(replayed.over).toBe(true);
    for (const [k, v] of Object.entries(payload.claimed)) expect(replayed[k as keyof typeof replayed]).toBe(v);
    const typed: GameResultInput = payload;
    expect(typed).toBeDefined();
  });
});

describe("preferences and sound", () => {
  it("reads versioned preferences and discards broken or outdated ones", () => {
    expect(readTdPrefs()).toMatchObject({ v: 1, options: { mode: "classic", difficulty: "normal", mapId: "green-valley" }, sound: DEFAULT_SOUND });
    localStorage.setItem(TD_PREFS_KEY, JSON.stringify({ v: 1, options: { mode: "challenge", difficulty: "x", mapId: "lava-world" }, sound: { sfxOn: false, musicVolume: 9 } }));
    expect(readTdPrefs()).toMatchObject({
      options: { mode: "challenge", difficulty: "normal", mapId: "green-valley", challengeId: "frugal" },
      sound: { sfxOn: false, musicOn: true, musicVolume: DEFAULT_SOUND.musicVolume },
    });
    localStorage.setItem(TD_PREFS_KEY, JSON.stringify({ v: 0, options: { mode: "endless" } }));
    expect(readTdPrefs().options.mode).toBe("classic");
    localStorage.setItem(TD_PREFS_KEY, "{broken");
    expect(readTdPrefs().options.mode).toBe("classic");
  });

  it("stays silent before a gesture and honours the effects switch", () => {
    const oscillators: unknown[] = [];
    const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
    const node = () => ({ connect: vi.fn().mockImplementation((n: unknown) => n) });
    class FakeContext {
      state = "running";
      currentTime = 0;
      sampleRate = 8000;
      destination = {};
      createGain() { return { ...node(), gain: param() }; }
      createOscillator() { const o = { ...node(), type: "", frequency: param(), start: vi.fn(), stop: vi.fn() }; oscillators.push(o); return o; }
      createBiquadFilter() { return { ...node(), type: "", frequency: param() }; }
      createBufferSource() { return { ...node(), buffer: null, start: vi.fn(), stop: vi.fn() }; }
      createBuffer() { return { getChannelData: () => new Float32Array(8000) }; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const audio = new TdAudio();
      audio.play([{ kind: "build", x: 0, y: 0, tower: "archer" }]);
      expect(oscillators).toHaveLength(0); // locked until the first gesture
      audio.unlock();
      audio.play([
        { kind: "build", x: 0, y: 0, tower: "archer" }, { kind: "bossSpawn", boss: "warlord" },
        { kind: "waveClear", wave: 1, gold: 29, perfect: true }, { kind: "leak", damage: 1, boss: false }, { kind: "victory" },
      ]);
      const after = oscillators.length;
      expect(after).toBeGreaterThan(5);
      audio.setSettings({ ...DEFAULT_SOUND, sfxOn: false });
      audio.play([{ kind: "defeat" }, { kind: "upgrade", x: 0, y: 0, level: 2 }]);
      expect(oscillators).toHaveLength(after);
      audio.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
