import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  TennisBreakoutGame,
  replayTennisBreakout,
  tbEventCodec,
  type GameResultInput,
  type TennisBreakoutResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildTennisBreakoutResult } from "../../components/games/tennis-breakout/useTennisBreakout.js";
import { DEFAULT_SOUND, TennisAudio } from "../../components/games/tennis-breakout/audio.js";
import { TB_PREFS_KEY, TennisBreakoutPage, readTbPrefs } from "./tennis-breakout.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: { games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() } },
}));

const SEED = 2024;
const SESSION_ID = "99999999-9999-4999-8999-999999999999";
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
  games.myStatistics.mockResolvedValue({ bestScore: 4321, byDifficulty: [] } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "tennis-breakout", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
});

const renderPage = () => render(<MemoryRouter><TennisBreakoutPage /></MemoryRouter>);
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Play/ }));
  await waitFor(() => expect(screen.queryByText("🎾 Tennis Breakout")).toBeNull());
};

describe("TennisBreakoutPage", () => {
  it("shows the main menu with difficulties, modes, record, rules, the court and the HUD", async () => {
    renderPage();
    expect(screen.getByText("🎾 Tennis Breakout")).toBeInTheDocument();
    expect(screen.getByLabelText("Тенісний корт")).toBeInTheDocument();
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    for (const label of ["Easy", "Normal", "Hard", "Classic", "Endless"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Відбивайте м'яч ракеткою/).length).toBeGreaterThan(0);
    // The record is read for the chosen difficulty + mode.
    expect(await screen.findAllByText("4 321")).not.toHaveLength(0);
    expect(games.myStatistics).toHaveBeenCalledWith("tennis-breakout", "all", 2, undefined, "classic");
  });

  it("starts a server session with the chosen settings, serves, pauses and resumes", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Hard")[0]!);
    fireEvent.click(screen.getAllByText("Endless")[0]!);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("tennis-breakout", { difficulty: 3, mode: "endless" });
    expect(screen.getAllByText("Гра триває").length).toBeGreaterThan(0);
    act(() => { fireEvent.keyDown(window, { code: "Space" }); });

    fireEvent.keyDown(window, { code: "Escape" });
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Перезапустити рівень/ })).toBeInTheDocument();
    const pauseMenu = screen.getByRole("heading", { name: "Пауза" }).closest(".game-screen") as HTMLElement;
    fireEvent.click(within(pauseMenu).getByRole("button", { name: /Продовжити/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Пауза" })).toBeNull());
    expect(JSON.parse(localStorage.getItem(TB_PREFS_KEY)!)).toMatchObject({ difficulty: 3, mode: "endless" });
  });

  it("turns keys into recorded engine inputs; leaving to the menu submits nothing", async () => {
    renderPage();
    await start();
    act(() => { fireEvent.keyDown(window, { code: "ArrowLeft" }); });
    act(() => { fireEvent.keyUp(window, { code: "ArrowLeft" }); });
    act(() => { fireEvent.keyDown(window, { code: "KeyD" }); });
    fireEvent.keyDown(window, { code: "KeyP" });
    fireEvent.click(await screen.findByRole("button", { name: /Вийти в меню/ }));
    expect(await screen.findByText("🎾 Tennis Breakout")).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();
  });

  it("toggles sound effects and music from the HUD and remembers them", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Звукові ефекти" }));
    fireEvent.click(screen.getByRole("button", { name: "Музика" }));
    expect(JSON.parse(localStorage.getItem(TB_PREFS_KEY)!).sound).toMatchObject({ sfxOn: false, musicOn: false });
    expect(screen.getByRole("button", { name: "Звукові ефекти" })).toHaveAttribute("aria-pressed", "false");
  });

  it("builds a result payload the server replays to the same numbers", () => {
    const g = new TennisBreakoutGame({ seed: SEED, difficulty: 3, mode: "classic" });
    for (let t = 200; !g.over && t < 30 * 60_000; t += 400) {
      if (g.phase === "ready" || g.phase === "levelComplete") g.input("launch", t - 100);
      g.input("aim", t, (t * 7) % 800);
    }
    g.advance(30 * 60_000);
    expect(g.over).toBe(true);
    const payload = buildTennisBreakoutResult(g, SESSION_ID) as TennisBreakoutResultInput;
    expect(payload.sessionId).toBe(SESSION_ID);
    const replayed = replayTennisBreakout(g.settings, tbEventCodec.decode(payload.events), payload.claimed.durationMs);
    expect(replayed.over).toBe(true);
    for (const [k, v] of Object.entries(payload.claimed)) expect(replayed[k as keyof typeof replayed]).toBe(v);
    const typed: GameResultInput = payload;
    expect(typed).toBeDefined();
  });
});

describe("sound settings", () => {
  it("reads saved preferences and repairs invalid ones", () => {
    expect(readTbPrefs()).toMatchObject({ difficulty: 2, mode: "classic", sound: DEFAULT_SOUND });
    localStorage.setItem(TB_PREFS_KEY, JSON.stringify({ difficulty: 9, mode: "x", sound: { sfxOn: false, musicVolume: 7 } }));
    expect(readTbPrefs()).toMatchObject({ difficulty: 2, mode: "classic", sound: { sfxOn: false, musicOn: true, musicVolume: DEFAULT_SOUND.musicVolume } });
    localStorage.setItem(TB_PREFS_KEY, "{broken");
    expect(readTbPrefs().difficulty).toBe(2);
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
      const audio = new TennisAudio();
      audio.play([{ type: "racketHit", x: 0, y: 0, power: 0.5 }]);
      expect(oscillators).toHaveLength(0); // locked until the first gesture
      audio.unlock();
      expect(audio.unlocked).toBe(true);
      audio.play([{ type: "racketHit", x: 0, y: 0, power: 0.5 }, { type: "brickBreak", x: 0, y: 0, w: 1, h: 1, color: "#fff", strong: false }]);
      const afterHits = oscillators.length;
      expect(afterHits).toBeGreaterThan(0);

      audio.setSettings({ ...DEFAULT_SOUND, sfxOn: false });
      audio.play([{ type: "explosion", x: 0, y: 0, count: 3 }]);
      audio.newRecord();
      expect(oscillators).toHaveLength(afterHits);
      // Effects and music have separate gains: effects off → 0, music keeps its volume.
      const [sfx, music] = gains;
      expect(sfx!.value).toBe(0);
      expect(music!.value).toBeGreaterThan(0);

      audio.setSettings({ ...DEFAULT_SOUND, musicOn: false });
      audio.startMusic();
      expect(oscillators).toHaveLength(afterHits); // music stays off
      audio.setSettings(DEFAULT_SOUND);
      audio.startMusic();
      expect(oscillators.length).toBeGreaterThan(afterHits);
      audio.dispose();
      expect(audio.unlocked).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
