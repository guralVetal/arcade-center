import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  PB_FLIPPER,
  pbEventCodec,
  playPinball,
  replayPinball,
  type GameResultInput,
  type PinballResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildPinballResult } from "../../components/games/pinball/usePinball.js";
import { DEFAULT_SOUND, PinballAudio } from "../../components/games/pinball/audio.js";
import { PinballControls } from "../../components/games/pinball/controls.js";
import { PB_PREFS_KEY, PinballPage, readPbPrefs } from "./pinball.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: {
    games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() },
    profile: { progress: vi.fn() },
  },
}));

const SEED = 4711;
const SESSION_ID = "88888888-8888-4888-8888-888888888888";
const games = vi.mocked(api.games);
const profile = vi.mocked(api.profile);

beforeAll(() => {
  // jsdom has no canvas: the renderer then simply draws nothing.
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  games.myStatistics.mockResolvedValue({ bestScore: 98_765, byDifficulty: [] } as never);
  profile.progress.mockResolvedValue({ progress: { level: 4 }, achievementsUnlocked: 0, totalGames: 0 } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "pinball", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
});

const renderPage = () => render(<MemoryRouter><PinballPage /></MemoryRouter>);
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Play/ }));
  await waitFor(() => expect(screen.queryByText("🕹️ Pinball")).toBeNull());
};

describe("PinballPage", () => {
  it("shows the main menu with tables, modes, record, rules, the table and the HUD", async () => {
    renderPage();
    expect(screen.getByText("🕹️ Pinball")).toBeInTheDocument();
    expect(screen.getByLabelText("Ігровий стіл Neon City")).toBeInTheDocument();
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    for (const label of ["Classic", "Time Attack", "Mission Mode"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Утримуйте пуск/).length).toBeGreaterThan(0);
    expect(await screen.findAllByText("98 765")).not.toHaveLength(0);
    expect(games.myStatistics).toHaveBeenCalledWith("pinball", "all", 1, undefined, "classic");
    // Level 4: Neon City and Space Adventure are open, the rest show the level they need.
    await waitFor(() => expect(screen.getAllByRole("radio", { name: /Space Adventure/ })[0]).toBeEnabled());
    expect(screen.getAllByRole("radio", { name: /Wild West/ })[0]).toBeDisabled();
    expect(screen.getAllByText("Рівень 12").length).toBeGreaterThan(0);
  });

  it("starts a server session with the chosen table and mode, pauses and resumes", async () => {
    renderPage();
    await waitFor(() => expect(screen.getAllByRole("radio", { name: /Space Adventure/ })[0]).toBeEnabled());
    fireEvent.click(screen.getAllByRole("radio", { name: /Space Adventure/ })[0]!);
    fireEvent.click(screen.getAllByText("Time Attack")[0]!);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("pinball", { table: 2, mode: "timeAttack" });
    expect(screen.getAllByText("Гра триває").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Кульки: без обмежень")).toBeInTheDocument();

    fireEvent.keyDown(window, { code: "Escape" });
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    const pauseMenu = screen.getByRole("heading", { name: "Пауза" }).closest(".game-screen") as HTMLElement;
    expect(within(pauseMenu).getByRole("button", { name: /Restart/ })).toBeInTheDocument();
    fireEvent.click(within(pauseMenu).getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Пауза" })).toBeNull());
    expect(JSON.parse(localStorage.getItem(PB_PREFS_KEY)!)).toMatchObject({ table: 2, mode: "timeAttack" });
  });

  it("turns keys, touch buttons and table touches into recorded engine inputs; leaving submits nothing", async () => {
    renderPage();
    await start();
    act(() => { fireEvent.keyDown(window, { code: "ArrowLeft" }); });
    act(() => { fireEvent.keyDown(window, { code: "KeyX" }); });
    act(() => { fireEvent.keyUp(window, { code: "ArrowLeft" }); });
    act(() => { fireEvent.keyUp(window, { code: "KeyX" }); });
    // Space: hold the plunger, release to launch.
    act(() => { fireEvent.keyDown(window, { code: "Space" }); });
    act(() => { fireEvent.keyUp(window, { code: "Space" }); });
    // Both on-screen flipper buttons held at once, with two fingers.
    const left = screen.getByRole("button", { name: "Лівий фліпер" });
    const right = screen.getByRole("button", { name: "Правий фліпер" });
    act(() => { fireEvent.pointerDown(left, { pointerId: 1 }); });
    act(() => { fireEvent.pointerDown(right, { pointerId: 2 }); });
    act(() => { fireEvent.pointerUp(left, { pointerId: 1 }); });
    act(() => { fireEvent.pointerCancel(right, { pointerId: 2 }); });
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Main Menu/ }));
    expect(await screen.findByText("🕹️ Pinball")).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();
  });

  it("toggles sound effects and music from the HUD and remembers them", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Звукові ефекти" }));
    fireEvent.click(screen.getByRole("button", { name: "Музика" }));
    expect(JSON.parse(localStorage.getItem(PB_PREFS_KEY)!).sound).toMatchObject({ sfxOn: false, musicOn: false });
    expect(screen.getByRole("button", { name: "Звукові ефекти" })).toHaveAttribute("aria-pressed", "false");
  });

  it("builds a result payload the server replays to the same numbers", () => {
    const g = playPinball({ seed: SEED, table: 1, mode: "classic" });
    expect(g.over).toBe(true);
    const payload = buildPinballResult(g, SESSION_ID) as PinballResultInput;
    expect(payload.sessionId).toBe(SESSION_ID);
    const replayed = replayPinball(g.settings, pbEventCodec.decode(payload.events), payload.claimed.durationMs);
    expect(replayed.over).toBe(true);
    for (const [k, v] of Object.entries(payload.claimed)) expect(replayed[k as keyof typeof replayed]).toBe(v);
    const typed: GameResultInput = payload;
    expect(typed).toBeDefined();
  });
});

describe("input manager", () => {
  it("keeps a control down while any source holds it and releases everything on blur", () => {
    const sent: string[] = [];
    const c = new PinballControls((a) => sent.push(a));
    c.press("left", "key-ArrowLeft");
    c.press("left", "btn-left-1");
    c.press("right", "btn-right-2");
    c.release("left", "key-ArrowLeft");
    expect(c.isDown("left")).toBe(true);
    c.releaseSource("btn-left-1");
    c.releaseSource("btn-left-1");
    expect(sent).toEqual(["leftDown", "rightDown", "leftUp"]);
    c.press("plunger", "key-Space");
    c.releaseAll();
    expect(sent).toEqual(["leftDown", "rightDown", "leftUp", "plungerDown", "rightUp", "plungerUp"]);
  });

  it("re-syncs the engine after a pause", () => {
    const sent: string[] = [];
    const c = new PinballControls((a) => sent.push(a));
    const game = { flippers: [{ pressed: true }, { pressed: false }], plungerHeld: false } as never;
    c.press("right", "k");
    sent.length = 0;
    c.sync(game);
    expect(sent).toEqual(["leftUp", "rightDown"]);
    expect(PB_FLIPPER.upAngle).toBeLessThan(PB_FLIPPER.restAngle);
  });
});

describe("preferences and sound", () => {
  it("reads saved preferences and repairs invalid ones", () => {
    expect(readPbPrefs()).toMatchObject({ table: 1, mode: "classic", sound: DEFAULT_SOUND });
    localStorage.setItem(PB_PREFS_KEY, JSON.stringify({ table: 9, mode: "x", sound: { sfxOn: false, musicVolume: 7 } }));
    expect(readPbPrefs()).toMatchObject({ table: 1, mode: "classic", sound: { sfxOn: false, musicOn: true, musicVolume: DEFAULT_SOUND.musicVolume } });
    localStorage.setItem(PB_PREFS_KEY, "{broken");
    expect(readPbPrefs().table).toBe(1);
  });

  it("AudioManager stays silent before a gesture and honours the effect / music switches", () => {
    const oscillators: unknown[] = [];
    const gains: { value: number }[] = [];
    const param = () => {
      const p = { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn((v: number) => { p.value = v; }) };
      return p;
    };
    const node = () => ({ connect: vi.fn().mockImplementation((n: unknown) => n) });
    class FakeContext {
      state = "running";
      currentTime = 0;
      sampleRate = 8000;
      destination = {};
      createGain() { const g = { ...node(), gain: param() }; gains.push(g.gain); return g; }
      createOscillator() { const o = { ...node(), type: "", frequency: param(), detune: param(), start: vi.fn(), stop: vi.fn() }; oscillators.push(o); return o; }
      createBiquadFilter() { return { ...node(), type: "", frequency: param(), Q: param() }; }
      createBufferSource() { return { ...node(), buffer: null, start: vi.fn(), stop: vi.fn() }; }
      createBuffer() { return { getChannelData: () => new Float32Array(8000) }; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const audio = new PinballAudio();
      audio.play([{ type: "bumper", x: 0, y: 0, kind: "standard", scored: true }]);
      expect(oscillators).toHaveLength(0); // locked until the first gesture
      audio.unlock();
      expect(audio.unlocked).toBe(true);
      audio.play([
        { type: "launch", power: 1 }, { type: "bumper", x: 0, y: 0, kind: "super", scored: true }, { type: "flipper", side: "left", up: true },
        { type: "rampComplete", side: "left", repeat: false }, { type: "missionComplete", title: "x" }, { type: "extraBall" }, { type: "ballLost" },
      ]);
      const afterHits = oscillators.length;
      expect(afterHits).toBeGreaterThan(5);

      audio.setSettings({ ...DEFAULT_SOUND, sfxOn: false });
      audio.play([{ type: "explosion", x: 0, y: 0 }, { type: "gameOver" }]);
      audio.newRecord();
      expect(oscillators).toHaveLength(afterHits);
      const [sfx, music] = gains;
      expect(sfx!.value).toBe(0);
      expect(music!.value).toBeGreaterThan(0);

      audio.setSettings({ ...DEFAULT_SOUND, musicOn: false });
      audio.startMusic();
      expect(oscillators).toHaveLength(afterHits);
      audio.setSettings(DEFAULT_SOUND);
      audio.setStyle("western");
      audio.startMusic();
      expect(oscillators.length).toBeGreaterThan(afterHits);
      audio.dispose();
      expect(audio.unlocked).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
