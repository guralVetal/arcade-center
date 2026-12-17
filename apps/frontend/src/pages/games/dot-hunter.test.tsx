import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  DotHunterGame,
  dhEventCodec,
  dhPlayWithAutopilot,
  replayDotHunter,
  type GameResultInput,
  type DotHunterResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildDotHunterResult } from "../../components/games/dot-hunter/useDotHunter.js";
import { DEFAULT_SOUND, DotHunterAudio } from "../../components/games/dot-hunter/audio.js";
import { musicFor } from "../../components/games/dot-hunter/DotHunterCanvas.js";
import { DH_PREFS_KEY, DotHunterPage, readPmPrefs } from "./dot-hunter.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: { games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() } },
}));

const SEED = 2024;
const SESSION_ID = "88888888-8888-4888-8888-888888888888";
const games = vi.mocked(api.games);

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
  games.myStatistics.mockResolvedValue({ bestScore: 5678, byDifficulty: [] } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "dot-hunter", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
  games.submitResult.mockImplementation(async (_game, body) => ({
    result: { id: 1, gameCode: "dot-hunter", score: (body as DotHunterResultInput).claimed.score, level: 1, linesCleared: 0, difficulty: 2, durationSeconds: 1, details: {}, createdAt: new Date().toISOString() },
    isPersonalBest: false, previousBest: 0, newAchievements: [],
  }) as never);
});

const renderPage = () => render(<MemoryRouter><DotHunterPage /></MemoryRouter>);
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Play/ }));
  await screen.findByRole("heading", { name: "Ready?" });
};
/** The Start button of the Ready screen (the side panel has its own "Start" for a new game). */
const readyStart = () => within(screen.getByRole("heading", { name: "Ready?" }).closest(".game-screen") as HTMLElement)
  .getByRole("button", { name: /Start/ });

describe("DotHunterPage", () => {
  it("shows the main menu with difficulties, record, rules, sound settings, the maze and the HUD", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "DotHunter", level: 2 })).toBeInTheDocument();
    expect(screen.getByLabelText("Лабіринт")).toBeInTheDocument();
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    expect(screen.getByLabelText("Стан привидів")).toBeInTheDocument();
    for (const label of ["Easy", "Normal", "Hard"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Збирайте всі точки/).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Background Music").length).toBeGreaterThan(0);
    expect(await screen.findAllByText("5 678")).not.toHaveLength(0);
    expect(games.myStatistics).toHaveBeenCalledWith("dot-hunter", "all", 2);
  });

  it("starts a session with the chosen difficulty, waits on Ready, then Space starts the run", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Hard")[0]!);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("dot-hunter", { difficulty: 3, mode: "classic" });
    expect(games.myStatistics).toHaveBeenLastCalledWith("dot-hunter", "all", 3);
    act(() => { fireEvent.keyDown(window, { code: "Space" }); });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Ready?" })).toBeNull());
    expect(JSON.parse(localStorage.getItem(DH_PREFS_KEY)!)).toMatchObject({ difficulty: 3 });
  });

  it("pauses with Continue / Restart / Main Menu / sound settings and resumes", async () => {
    renderPage();
    await start();
    fireEvent.click(readyStart());
    fireEvent.keyDown(window, { code: "Escape" });
    const heading = await screen.findByRole("heading", { name: "Пауза" });
    const menu = heading.closest(".game-screen") as HTMLElement;
    for (const name of [/Continue/, /Restart/, /Main Menu/, /Завершити й зберегти/]) expect(within(menu).getByRole("button", { name })).toBeInTheDocument();
    expect(within(menu).getByLabelText("Sound Effects")).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Пауза" })).toBeNull());
  });

  it("leaving to the menu submits nothing; ending from the pause menu saves the result once", async () => {
    renderPage();
    await start();
    act(() => { fireEvent.keyDown(window, { code: "ArrowUp" }); });
    act(() => { fireEvent.keyDown(window, { code: "KeyD" }); });
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Main Menu/ }));
    expect(await screen.findByRole("heading", { name: "DotHunter", level: 2 })).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();

    await start();
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Завершити й зберегти/ }));
    expect(await screen.findByRole("heading", { name: "Game Over" })).toBeInTheDocument();
    await waitFor(() => expect(games.submitResult).toHaveBeenCalledTimes(1));
    const [code, payload] = games.submitResult.mock.calls[0]!;
    expect(code).toBe("dot-hunter");
    expect(payload).toMatchObject({ sessionId: SESSION_ID });
    expect(dhEventCodec.decode((payload as DotHunterResultInput).events).map((e) => e.action)).toEqual(["quit"]);
    expect(await screen.findByText("Результат збережено")).toBeInTheDocument();
  });

  it("steers with the on-screen D-pad", async () => {
    renderPage();
    await start();
    fireEvent.click(readyStart());
    const pad = screen.getByLabelText("Сенсорне керування");
    fireEvent.pointerDown(within(pad).getByRole("button", { name: "Вгору" }));
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Завершити й зберегти/ }));
    await waitFor(() => expect(games.submitResult).toHaveBeenCalled());
    const payload = games.submitResult.mock.calls[0]![1] as DotHunterResultInput;
    expect(dhEventCodec.decode(payload.events).map((e) => e.action)).toEqual(["start", "up", "quit"]);
  });

  it("toggles sound effects and music from the HUD and remembers them", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Звукові ефекти" }));
    fireEvent.click(screen.getByRole("button", { name: "Музика" }));
    expect(JSON.parse(localStorage.getItem(DH_PREFS_KEY)!).sound).toMatchObject({ sfxOn: false, musicOn: false });
    expect(screen.getByRole("button", { name: "Звукові ефекти" })).toHaveAttribute("aria-pressed", "false");
  });

  it("builds a result payload the server replays to the same numbers", () => {
    const g = dhPlayWithAutopilot(new DotHunterGame({ seed: SEED, difficulty: 2, mode: "classic" }));
    const payload = buildDotHunterResult(g, SESSION_ID);
    const replayed = replayDotHunter(g.settings, dhEventCodec.decode(payload.events), payload.claimed.durationMs);
    expect(replayed.over).toBe(true);
    for (const [k, v] of Object.entries(payload.claimed)) expect(replayed[k as keyof typeof replayed]).toBe(v);
    const typed: GameResultInput = payload;
    expect(typed).toBeDefined();
  });
});

describe("sound", () => {
  it("reads saved preferences and repairs invalid ones", () => {
    expect(readPmPrefs()).toMatchObject({ difficulty: 2, sound: DEFAULT_SOUND });
    localStorage.setItem(DH_PREFS_KEY, JSON.stringify({ difficulty: 9, sound: { sfxOn: false, musicVolume: 7 } }));
    expect(readPmPrefs()).toMatchObject({ difficulty: 2, sound: { sfxOn: false, musicOn: true, musicVolume: DEFAULT_SOUND.musicVolume } });
    localStorage.setItem(DH_PREFS_KEY, "{broken");
    expect(readPmPrefs().difficulty).toBe(2);
  });

  it("picks the maze loop while playing, the frightened loop under a pellet and silence otherwise", () => {
    const g = new DotHunterGame({ seed: 1, difficulty: 2, mode: "classic" });
    expect(musicFor(g, "running")).toBe("off"); // Ready
    g.input("start", 0);
    expect(musicFor(g, "running")).toBe("maze");
    expect(musicFor(g, "paused")).toBe("off");
    g.frightTicks = 100;
    expect(musicFor(g, "running")).toBe("fright");
    expect(musicFor(null, "running")).toBe("off");
  });

  it("AudioManager stays silent before a gesture, rate-limits dots and honours the switches", () => {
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
      createOscillator() { const o = { ...node(), type: "", frequency: param(), start: vi.fn(), stop: vi.fn() }; oscillators.push(o); return o; }
      createBiquadFilter() { return { ...node(), type: "", frequency: param(), Q: param() }; }
      createBufferSource() { return { ...node(), buffer: null, start: vi.fn(), stop: vi.fn() }; }
      createBuffer() { return { getChannelData: () => new Float32Array(8000) }; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const audio = new DotHunterAudio();
      audio.play([{ type: "pellet", x: 0, y: 0 }]);
      expect(oscillators).toHaveLength(0); // locked until the first gesture
      audio.unlock();
      expect(audio.unlocked).toBe(true);

      // Ten dots in the same instant make a single blip.
      audio.play(Array.from({ length: 10 }, () => ({ type: "dot" as const, x: 0, y: 0 })));
      expect(oscillators).toHaveLength(1);
      audio.play([{ type: "ghostEaten", x: 0, y: 0, points: 200, chain: 1, ghost: 0 }]);
      const afterEffects = oscillators.length;
      expect(afterEffects).toBeGreaterThan(1);

      audio.setSettings({ ...DEFAULT_SOUND, sfxOn: false });
      audio.play([{ type: "death", x: 0, y: 0 }]);
      audio.newRecord();
      expect(oscillators).toHaveLength(afterEffects);
      const [sfx, music] = gains;
      expect(sfx!.value).toBe(0);
      expect(music!.value).toBeGreaterThan(0);

      audio.setSettings({ ...DEFAULT_SOUND, musicOn: false });
      audio.setMusic("maze");
      expect(audio.currentTrack).toBe("off");
      expect(oscillators).toHaveLength(afterEffects);
      audio.setSettings(DEFAULT_SOUND);
      audio.setMusic("maze");
      expect(audio.currentTrack).toBe("maze");
      expect(oscillators.length).toBeGreaterThan(afterEffects);
      audio.setMusic("fright");
      expect(audio.currentTrack).toBe("fright");
      audio.dispose();
      expect(audio.unlocked).toBe(false);
      expect(audio.currentTrack).toBe("off");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
