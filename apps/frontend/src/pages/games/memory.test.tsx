import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMemoryDeck, memoryEventCodec, replayMemory, type GameResultInput, type MemoryCard } from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { MemoryPage } from "./memory.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: { games: { startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn() } },
}));

const SEED = 777;
const SESSION_ID = "66666666-6666-4666-8666-666666666666";
const games = vi.mocked(api.games);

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
  games.myStatistics.mockResolvedValue({ byDifficulty: [] } as never);
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "memory", seed: SEED, settings: body as Record<string, unknown>, startedAt: new Date().toISOString(),
  }));
  games.submitResult.mockImplementation(async (_game, body) => ({
    result: {
      id: 1, gameCode: "memory", score: (body as { claimed: { score: number } }).claimed.score, level: 1, linesCleared: 0,
      difficulty: 1, durationSeconds: 1, details: { won: (body as { claimed: { won: boolean } }).claimed.won }, createdAt: new Date().toISOString(),
    },
    isPersonalBest: true, previousBest: 0, newAchievements: [],
  }));
});

const renderPage = () => render(<MemoryRouter><MemoryPage /></MemoryRouter>);
const cell = (i: number) => document.querySelector(`[data-cell="${i}"]`) as HTMLElement;
const start = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Start/ }));
  await waitFor(() => expect(screen.queryByText("🃏 Memory Game")).toBeNull());
};
const pairsOf = (deck: MemoryCard[]) =>
  [...new Set(deck.map((c) => c.pairId))].map((id) => deck.filter((c) => c.pairId === id).map((c) => c.id));
const lastPayload = () => games.submitResult.mock.calls.at(-1)![1] as Extract<GameResultInput, { claimed: { pairs: number } }>;

describe("MemoryPage", () => {
  it("plays a Classic game to a win and submits a log the server can replay", async () => {
    renderPage();
    expect(document.querySelectorAll(".mem-card--down")).toHaveLength(12);
    await start();
    expect(games.startSession).toHaveBeenCalledWith("memory", { difficulty: 1, theme: "emojis", mode: "classic" });

    const pairs = pairsOf(createMemoryDeck(SEED, 6, "emojis"));
    // A single open card is not a move yet.
    fireEvent.click(cell(pairs[0]![0]!));
    expect(document.querySelectorAll(".mem-card--up")).toHaveLength(1);
    expect(screen.getByText("Moves").nextSibling!.textContent).toBe("0");
    fireEvent.click(cell(pairs[0]![1]!));
    expect(document.querySelectorAll(".mem-card--matched")).toHaveLength(2);
    expect(screen.getByText("Matches").nextSibling!.textContent).toBe("1 / 6");
    for (const [a, b] of pairs.slice(1)) {
      fireEvent.click(cell(a!));
      fireEvent.click(cell(b!));
    }

    expect(await screen.findByText(/You Win!/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Результат збережено")).toBeInTheDocument());
    expect(games.submitResult).toHaveBeenCalledTimes(1);
    const payload = lastPayload();
    expect(payload).toMatchObject({ sessionId: SESSION_ID, claimed: { won: true, pairs: 6, moves: 6, matches: 6, misses: 0, maxCombo: 6 } });
    const replayed = replayMemory(
      { seed: SEED, difficulty: 1, theme: "emojis", mode: "classic" }, memoryEventCodec.decode(payload.events),
    );
    expect(replayed).toMatchObject(payload.claimed);
    // The finished board takes no more input.
    fireEvent.click(cell(0));
    expect(games.submitResult).toHaveBeenCalledTimes(1);
  });

  it("blocks a third card while a mismatched pair is shown", async () => {
    renderPage();
    await start();
    const deck = createMemoryDeck(SEED, 6, "emojis");
    const a = deck[0]!;
    const b = deck.find((c) => c.pairId !== a.pairId)!;
    const third = deck.find((c) => c.id !== a.id && c.id !== b.id)!;
    fireEvent.click(cell(a.id));
    fireEvent.click(cell(b.id));
    fireEvent.click(cell(third.id));
    expect(document.querySelectorAll(".mem-card--up")).toHaveLength(2);
    expect(cell(third.id).className).toContain("mem-card--down");
    expect(screen.getByText("Misses").nextSibling!.textContent).toBe("1");
    // The pair closes by itself after the delay (game clock, no stacked timers).
    await waitFor(() => expect(document.querySelectorAll(".mem-card--up")).toHaveLength(0), { timeout: 2500 });
  });

  it("Practice plays locally: no server session, nothing submitted, unlimited hints", async () => {
    const seedSpy = vi.spyOn(crypto, "getRandomValues").mockImplementation((arr) => {
      (arr as Uint32Array)[0] = SEED;
      return arr;
    });
    renderPage();
    fireEvent.click(screen.getByText("Practice"));
    await start();
    expect(games.startSession).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Hint \(∞\)/ })).toBeEnabled();
    for (const [a, b] of pairsOf(createMemoryDeck(SEED, 6, "emojis"))) {
      fireEvent.click(cell(a!));
      fireEvent.click(cell(b!));
    }
    expect(await screen.findByText(/You Win!/)).toBeInTheDocument();
    expect(screen.getByText("Practice — без рейтингу")).toBeInTheDocument();
    expect(games.submitResult).not.toHaveBeenCalled();
    expect(screen.queryByText("Результат збережено")).toBeNull();
    seedSpy.mockRestore();
  });

  it("New Game during a started Classic game asks first and records it as unfinished", async () => {
    renderPage();
    await start();
    const [a, b] = pairsOf(createMemoryDeck(SEED, 6, "emojis"))[0]!;
    fireEvent.click(cell(a!));
    fireEvent.click(cell(b!));
    fireEvent.click(screen.getByRole("button", { name: /New Game/ }));
    expect(games.submitResult).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: /Так, завершити/ }));
    await waitFor(() => expect(games.submitResult).toHaveBeenCalledTimes(1));
    expect(lastPayload().claimed).toMatchObject({ won: false, matches: 1, moves: 1 });
    // Back on the setup screen, ready for another game.
    expect(await screen.findByText("🃏 Memory Game")).toBeInTheDocument();
    expect(document.querySelectorAll(".mem-card--down")).toHaveLength(12);
  });

  it("a hint shows all cards, is counted and limited to two in Classic", async () => {
    renderPage();
    await start();
    const hint = () => screen.getByRole("button", { name: /Hint/ });
    expect(hint().textContent).toContain("(2)");
    fireEvent.click(hint());
    expect(document.querySelectorAll(".mem-card--up")).toHaveLength(12);
    expect(hint()).toBeDisabled();
    expect(hint().textContent).toContain("(1)");
    await waitFor(() => expect(document.querySelectorAll(".mem-card--up")).toHaveLength(0), { timeout: 3500 });
    expect(hint()).toBeEnabled();
  });

  it("pause hides the cards and stops input; resume continues the same game", async () => {
    renderPage();
    await start();
    const [a, b] = pairsOf(createMemoryDeck(SEED, 6, "emojis"))[0]!;
    fireEvent.click(cell(a!));
    fireEvent.click(screen.getByRole("button", { name: /Pause/ }));
    expect(screen.getByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    expect(document.querySelectorAll(".mem-card--up")).toHaveLength(0);
    fireEvent.click(cell(b!));
    expect(document.querySelectorAll(".mem-card--matched")).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Resume/ })[0]!);
    expect(document.querySelectorAll(".mem-card--up")).toHaveLength(1);
    fireEvent.click(cell(b!));
    expect(document.querySelectorAll(".mem-card--matched")).toHaveLength(2);
  });
});
