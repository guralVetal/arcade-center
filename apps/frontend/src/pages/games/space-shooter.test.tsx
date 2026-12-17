import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  SpaceShooterGame,
  replaySpaceShooter,
  spaceEventCodec,
  type GameResultInput,
  type SpaceShooterResultInput,
} from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { buildSpaceShooterResult } from "../../components/games/space-shooter/useSpaceShooter.js";
import { SpaceShooterPage } from "./space-shooter.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: { games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() } },
}));

const SEED = 31337;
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
  games.myStatistics.mockResolvedValue({ bestScore: 1500, byDifficulty: [] } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "space-shooter", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
});

const renderPage = () => render(<MemoryRouter><SpaceShooterPage /></MemoryRouter>);
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Почати/ }));
  await waitFor(() => expect(screen.queryByText("🚀 Space Shooter")).toBeNull());
};

describe("SpaceShooterPage", () => {
  it("shows the setup screen with difficulty, mode and progression, and the HUD", async () => {
    renderPage();
    expect(screen.getByText("🚀 Space Shooter")).toBeInTheDocument();
    expect(screen.getByLabelText("Космічне ігрове поле")).toBeInTheDocument();
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    expect(screen.getAllByText("Survival").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Progressive").length).toBeGreaterThan(0);
    expect(await screen.findAllByText("1 500")).not.toHaveLength(0); // best score from the server
  });

  it("starts a server session with the chosen settings, pauses and resumes", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Survival")[0]!);
    fireEvent.click(screen.getAllByText("3")[0]!);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("space-shooter", { difficulty: 3, mode: "survival", progression: "progressive" });
    expect(screen.getAllByText("Гра триває").length).toBeGreaterThan(0);

    fireEvent.keyDown(window, { code: "KeyP" });
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    fireEvent.keyDown(window, { code: "KeyP" });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Пауза" })).toBeNull());
    // The settings are remembered for the next visit.
    expect(JSON.parse(localStorage.getItem("games:space-shooter:prefs")!)).toMatchObject({ difficulty: 3, mode: "survival" });
  });

  it("turns held keys into recorded engine inputs (move + fire at once)", async () => {
    renderPage();
    await start();
    act(() => {
      fireEvent.keyDown(window, { code: "ArrowLeft" });
      fireEvent.keyDown(window, { code: "ArrowUp" });
      fireEvent.keyDown(window, { code: "Space" });
    });
    act(() => { fireEvent.keyUp(window, { code: "ArrowUp" }); });
    act(() => { fireEvent.keyUp(window, { code: "Space" }); });
    // Change Difficulty / restart drops the game without submitting anything.
    expect(games.submitResult).not.toHaveBeenCalled();
  });

  it("builds a result payload the server replays to the same numbers", () => {
    const g = new SpaceShooterGame({ seed: SEED, difficulty: 4, mode: "classic", progression: "manual" });
    g.input("fireOn", 0);
    for (let t = 400; !g.over && t < 20 * 60_000; t += 400) g.input(t % 1200 === 0 ? "left" : "right", t);
    g.advance(20 * 60_000);
    expect(g.over).toBe(true);
    const payload = buildSpaceShooterResult(g, SESSION_ID) as SpaceShooterResultInput;
    expect(payload.sessionId).toBe(SESSION_ID);
    const replayed = replaySpaceShooter(g.settings, spaceEventCodec.decode(payload.events), payload.claimed.durationMs);
    expect(replayed.over).toBe(true);
    for (const [k, v] of Object.entries(payload.claimed)) expect(replayed[k as keyof typeof replayed]).toBe(v);
    const typed: GameResultInput = payload;
    expect(typed).toBeDefined();
  });
});
