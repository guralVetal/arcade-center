import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { replaySudoku, sudokuEventCodec, type SudokuResultInput, type SudokuSettings } from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { PRACTICE_SAVE_KEY } from "../../components/games/sudoku/useSudoku.js";
import { SUDOKU_PREFS_KEY, SudokuPage } from "./sudoku.js";

vi.mock("../../components/TopPanel.js", () => ({ default: () => null }));
vi.mock("../../api/endpoints.js", () => ({
  api: {
    games: {
      startSession: vi.fn(), submitResult: vi.fn(), myStatistics: vi.fn(), activeSession: vi.fn(),
      saveProgress: vi.fn(), abandonSession: vi.fn(), sudokuDaily: vi.fn(), sudokuCalendar: vi.fn(),
    },
  },
}));

const PUZZLE = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
const SOLUTION = "534678912672195348198342567859761423426853791713924856961537284287419635345286179";
const SESSION_ID = "99999999-9999-4999-8999-999999999999";
const EMPTIES = [...PUZZLE].map((ch, i) => (ch === "0" ? i : -1)).filter((i) => i >= 0);
const games = vi.mocked(api.games);

const DAILY = {
  date: "2026-11-15", today: true, difficulty: 3, status: "available" as const, result: null, rank: null, totalPlayers: 1,
  leaderboard: [{ rank: 1, userId: 2, displayName: "Bob", avatar: null, bestScore: 900, gamesPlayed: 1, maxLevel: 3, extra: { durationMs: 321_000 }, isMe: false }],
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  games.myStatistics.mockResolvedValue({ bestScore: 0, byDifficulty: [{ difficulty: 2, extra: { bestWinSeconds: 250 } }] } as never);
  games.activeSession.mockResolvedValue(null);
  games.saveProgress.mockResolvedValue({ savedAt: new Date().toISOString(), summary: {} });
  games.abandonSession.mockResolvedValue({ abandoned: 1 });
  games.sudokuDaily.mockResolvedValue(DAILY);
  games.sudokuCalendar.mockResolvedValue({ month: "2026-11", today: "2026-11-15", days: [{ date: "2026-11-15", difficulty: 1, status: "available", result: null }] });
  games.startSession.mockImplementation(async (_game, body) => ({
    sessionId: SESSION_ID, gameCode: "sudoku", seed: 1,
    settings: { ...(body as Record<string, unknown>), difficulty: 2, puzzle: PUZZLE, givens: 30, tier: 2 },
    startedAt: new Date().toISOString(),
  }));
  games.submitResult.mockImplementation(async (_game, body) => ({
    result: { id: 1, gameCode: "sudoku", score: (body as SudokuResultInput).claimed.score, level: 2, linesCleared: 0, difficulty: 2, durationSeconds: 1, details: {}, createdAt: new Date().toISOString() },
    isPersonalBest: true, previousBest: 0, newAchievements: [],
  }) as never);
});

const renderPage = () => render(<MemoryRouter><SudokuPage /></MemoryRouter>);
const cell = (i: number) => document.querySelector(`[data-cell="${i}"]`) as HTMLElement;
const key = (code: string, extra: Partial<KeyboardEventInit> = {}) => act(() => { fireEvent.keyDown(window, { code, ...extra }); });
const startClassic = async () => {
  await waitFor(() => expect(screen.getByRole("button", { name: /Почати/ })).not.toHaveClass("ant-btn-loading"));
  fireEvent.click(screen.getByRole("button", { name: /Почати/ }));
  await waitFor(() => expect(cell(0)).toHaveTextContent("5"));
};
const typeAt = (i: number, d: number) => { fireEvent.click(cell(i)); key(`Digit${d}`); };

describe("SudokuPage", () => {
  it("shows the menu, a 9×9 grid, the number pad, the HUD and today's Daily Sudoku", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Sudoku", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Поле судоку" }).querySelectorAll("[role=gridcell]")).toHaveLength(81);
    expect(screen.getByLabelText("Цифрова клавіатура")).toBeInTheDocument();
    expect(screen.getByLabelText("Інформаційна панель")).toBeInTheDocument();
    for (const l of ["Beginner", "Easy", "Medium", "Hard", "Expert"]) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(await screen.findByText("Bob")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Грати Daily Sudoku/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Календар щоденних завдань")).toBeInTheDocument();
    expect(games.activeSession).toHaveBeenCalledWith("sudoku", "classic");
  });

  it("starts a ranked Classic session with the chosen options and shows the server's givens", async () => {
    renderPage();
    fireEvent.click(screen.getAllByText("Hard")[0]!);
    fireEvent.click(screen.getByText("Check on Demand"));
    await startClassic();
    expect(games.startSession).toHaveBeenCalledWith("sudoku", { mode: "classic", difficulty: 4, checkMode: "onDemand", autoRemoveNotes: true });
    expect(cell(1)).toHaveTextContent("3");
    expect(cell(2)).toHaveTextContent("");
    expect(JSON.parse(localStorage.getItem(SUDOKU_PREFS_KEY)!)).toMatchObject({ difficulty: 4, checkMode: "onDemand" });
    // On-demand checking shows the Check button.
    expect(screen.getByRole("button", { name: /Check$/ })).toBeInTheDocument();
  });

  it("selects cells, enters, replaces and erases digits; givens can't be changed", async () => {
    renderPage();
    await startClassic();
    const c = EMPTIES[0]!;
    typeAt(c, Number(SOLUTION[c]));
    expect(cell(c)).toHaveTextContent(SOLUTION[c]!);
    expect(cell(c)).toHaveAttribute("aria-selected", "true");
    key("Backspace");
    expect(cell(c)).toHaveTextContent("");
    typeAt(0, 9);
    expect(cell(0)).toHaveTextContent("5");
  });

  it("instant check marks wrong digits and counts mistakes", async () => {
    renderPage();
    await startClassic();
    const c = EMPTIES[0]!;
    typeAt(c, (Number(SOLUTION[c]) % 9) + 1);
    expect(cell(c)).toHaveClass("sdk-cell--error");
    expect(within(screen.getByLabelText("Інформаційна панель")).getByText("1 / 5")).toBeInTheDocument();
  });

  it("notes mode, auto notes, undo and redo", async () => {
    renderPage();
    await startClassic();
    const c = EMPTIES[0]!;
    fireEvent.click(cell(c));
    key("KeyN");
    key("Digit1");
    key("Digit4");
    expect(cell(c).querySelector(".sdk-notes")).toHaveTextContent("14");
    key("KeyZ", { ctrlKey: true });
    expect(cell(c).querySelector(".sdk-notes")).toHaveTextContent("1");
    key("KeyZ", { ctrlKey: true, shiftKey: true });
    expect(cell(c).querySelector(".sdk-notes")).toHaveTextContent("14");
    key("KeyN");
    fireEvent.click(screen.getByRole("button", { name: /Auto Notes/ }));
    // Manual notes exist → asks before overwriting them.
    fireEvent.click(await screen.findByRole("button", { name: "Перерахувати" }));
    await waitFor(() => expect(cell(EMPTIES[5]!).querySelector(".sdk-notes")).not.toBeNull());
  });

  it("a hint fills the right digit and uses one of the level's hints", async () => {
    renderPage();
    await startClassic();
    const c = EMPTIES[3]!;
    fireEvent.click(cell(c));
    key("KeyH");
    expect(cell(c)).toHaveTextContent(SOLUTION[c]!);
    expect(cell(c)).toHaveClass("sdk-cell--hint");
    expect(within(screen.getByLabelText("Інформаційна панель")).getByText("Hints Remaining").nextSibling).toHaveTextContent("3");
  });

  it("pauses (board hidden) and resumes with P", async () => {
    renderPage();
    await startClassic();
    key("KeyP");
    expect(await screen.findByRole("heading", { name: "Пауза" })).toBeInTheDocument();
    expect(cell(0)).toHaveTextContent("");
    key("KeyP");
    await waitFor(() => expect(cell(0)).toHaveTextContent("5"));
  });

  it("autosaves progress on the server", async () => {
    renderPage();
    await startClassic();
    typeAt(EMPTIES[0]!, Number(SOLUTION[EMPTIES[0]!]));
    await waitFor(() => expect(games.saveProgress).toHaveBeenCalled(), { timeout: 3000 });
    const body = games.saveProgress.mock.calls[0]![1];
    expect(body.sessionId).toBe(SESSION_ID);
    expect(sudokuEventCodec.decode(body.events)).toHaveLength(1);
  });

  it("solving the puzzle shows the victory screen and submits a result the server can replay", async () => {
    renderPage();
    await startClassic();
    for (const c of EMPTIES) typeAt(c, Number(SOLUTION[c]));
    expect(await screen.findByLabelText("Перемога")).toBeInTheDocument();
    await waitFor(() => expect(games.submitResult).toHaveBeenCalled());
    const body = games.submitResult.mock.calls[0]![1] as SudokuResultInput;
    const settings: SudokuSettings = { puzzle: PUZZLE, difficulty: 2, mode: "classic", checkMode: "instant", autoRemoveNotes: true };
    const replayed = replaySudoku(settings, sudokuEventCodec.decode(body.events));
    expect(replayed.won).toBe(true);
    expect(body.claimed).toMatchObject({ won: true, mistakes: 0, hintsUsed: 0, moves: EMPTIES.length, score: replayed.score });
    for (const label of ["Same Difficulty", "New Game", "Change Difficulty", "Main Menu"]) {
      expect(within(screen.getByLabelText("Перемога")).getByRole("button", { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it("offers to continue an unfinished server game and restores it", async () => {
    const events = sudokuEventCodec.encode([{ t: 1000, action: "value", cell: EMPTIES[0]!, digit: Number(SOLUTION[EMPTIES[0]!]) }]);
    games.activeSession.mockResolvedValue({
      sessionId: SESSION_ID, gameCode: "sudoku", seed: 1, startedAt: new Date().toISOString(),
      settings: { mode: "classic", difficulty: 2, checkMode: "instant", autoRemoveNotes: true, puzzle: PUZZLE },
      progress: { events, elapsedMs: 5000, summary: { filled: 31 }, updatedAt: new Date().toISOString() },
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Продовжити/ }));
    await waitFor(() => expect(cell(EMPTIES[0]!)).toHaveTextContent(SOLUTION[EMPTIES[0]!]!));
    expect(games.startSession).not.toHaveBeenCalled();
  });

  it("Practice is local: no server session, saved in the browser", async () => {
    renderPage();
    fireEvent.click(screen.getByText("Practice"));
    fireEvent.click(screen.getAllByText("Beginner")[0]!);
    await waitFor(() => expect(screen.getByRole("button", { name: /Почати/ })).not.toHaveClass("ant-btn-loading"));
    fireEvent.click(screen.getByRole("button", { name: /Почати/ }));
    await waitFor(() => expect(document.querySelectorAll(".sdk-cell--given").length).toBeGreaterThanOrEqual(40), { timeout: 10_000 });
    expect(games.startSession).not.toHaveBeenCalled();
    const empty = [...Array(81).keys()].find((i) => !cell(i).classList.contains("sdk-cell--given"))!;
    typeAt(empty, 1);
    await waitFor(() => expect(localStorage.getItem(PRACTICE_SAVE_KEY)).not.toBeNull(), { timeout: 3000 });
    expect(games.saveProgress).not.toHaveBeenCalled();
  }, 20_000);
});
