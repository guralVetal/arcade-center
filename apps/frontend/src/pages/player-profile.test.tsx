import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import type { ProfileAchievement, ProfileGameStats, ProfileOverview } from "@pkg/shared";
import { levelProgress } from "@pkg/shared";
import { store } from "../store/index.js";
import { api } from "../api/endpoints.js";
import { PlayerProfilePage } from "./player-profile.js";
import { selectAchievements } from "../components/profile/AchievementsSection.js";

vi.mock("react-chartjs-2", () => ({
  Line: () => <div data-testid="xp-chart" />,
  Bar: () => <div data-testid="activity-chart" />,
}));

vi.mock("../api/endpoints.js", () => ({
  api: {
    profile: {
      overview: vi.fn(),
      achievements: vi.fn(),
      activity: vi.fn(),
      setAvatarPreset: vi.fn(),
    },
  },
}));

const profileApi = api.profile as unknown as Record<"overview" | "achievements" | "activity" | "setAvatarPreset", ReturnType<typeof vi.fn>>;

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const CODES = ["cube-lines", "snake", "minesweeper", "2048", "memory", "space-shooter", "tennis-breakout", "dot-hunter", "sudoku", "simon-says", "pinball", "tower-defense"] as const;

const gameStats = (code: (typeof CODES)[number], over: Partial<ProfileGameStats> = {}): ProfileGameStats => ({
  gameCode: code, gamesPlayed: 0, bestScore: 0, averageScore: 0, totalLines: 0, maxLevel: 0,
  totalDurationSeconds: 0, averageDurationSeconds: 0, wins: null, losses: null, recordsSet: 0, lastPlayedAt: null,
  extra: {}, ...over,
});

const medal = (over: Partial<ProfileAchievement>): ProfileAchievement => ({
  key: "arcade:first_steps", code: "first_steps", category: "general", gameCode: null, title: "First Steps",
  description: "Зіграти першу партію", icon: "👣", rarity: "common", xpReward: 25, status: "unlocked",
  progress: null, unlockedAt: "2026-11-10T10:00:00Z", ...over,
});

const ACHIEVEMENTS: ProfileAchievement[] = [
  medal({}),
  medal({ key: "arcade:veteran", code: "veteran", title: "Veteran", rarity: "legendary", status: "in_progress", progress: { current: 12, target: 500 }, unlockedAt: null }),
  medal({ key: "minesweeper:expert", code: "expert", title: "Expert", category: "game", gameCode: "minesweeper", rarity: "epic", status: "locked", unlockedAt: null }),
  medal({ key: "snake:first_apple", code: "first_apple", title: "First Apple", category: "game", gameCode: "snake", rarity: "common", unlockedAt: "2026-11-12T10:00:00Z" }),
];

const overview = (over: Partial<ProfileOverview> = {}): ProfileOverview => ({
  player: {
    userId: 7, displayName: "Vitalii G", firstname: "Vitalii", lastname: "G", email: "v@x.co",
    avatar: "/api/avatars/presets/fox.svg", registeredAt: "2026-01-05T00:00:00Z",
  },
  progress: levelProgress(450),
  stats: {
    totalGames: 12, totalWins: 3, totalLosses: 1, winRate: 75, totalPlayTimeSeconds: 3600, totalXp: 450, level: 3,
    achievementsUnlocked: 2, achievementsTotal: 4, gamesPlayed: 2, activeDays: 4, recordsSet: 1,
  },
  games: CODES.map((c) => (c === "minesweeper"
    ? gameStats(c, { gamesPlayed: 4, wins: 3, losses: 1, bestScore: 900, lastPlayedAt: "2026-11-12T10:00:00Z", extra: { averageWinSeconds: 70, revealed: 300, flagsPlaced: 20 } })
    : c === "snake" ? gameStats(c, { gamesPlayed: 8, bestScore: 640, extra: { maxLength: 31, foodEaten: 50, bonusEaten: 4 }, lastPlayedAt: "2026-11-11T10:00:00Z" })
      : gameStats(c))),
  records: [
    { gameCode: "minesweeper", difficulty: 1, mode: "classic", metric: "duration", score: 600, durationSeconds: 61, achievedAt: "2026-11-12T10:00:00Z", attempts: 3, resultId: 1, details: { durationMs: 61_000 } },
    { gameCode: "snake", difficulty: null, mode: "classic", metric: "score", score: 640, durationSeconds: 120, achievedAt: "2026-11-11T10:00:00Z", attempts: 8, resultId: 2, details: {} },
  ],
  recentAchievements: [ACHIEVEMENTS[3]!, ACHIEVEMENTS[0]!],
  xpTimeline: [{ date: "2026-11-10", xp: 200, totalXp: 200 }, { date: "2026-11-12", xp: 250, totalXp: 450 }],
  activity: Array.from({ length: 30 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, games: i % 3 })),
  generatedAt: "2026-11-14T10:00:00Z",
  ...over,
});

const renderPage = () => render(
  <Provider store={store}>
    <MemoryRouter><PlayerProfilePage /></MemoryRouter>
  </Provider>,
);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  profileApi.achievements.mockResolvedValue({ achievements: ACHIEVEMENTS, unlockedCount: 2, total: 4 });
  profileApi.activity.mockResolvedValue({
    rows: [{
      resultId: 1, gameCode: "minesweeper", score: 600, level: 1, difficulty: 1, durationSeconds: 61, mode: "classic",
      outcome: "win", xpEarned: 72, isRecord: true, details: {}, createdAt: "2026-11-12T10:00:00Z",
    }],
    total: 1, page: 1, limit: 5,
  });
});

describe("player profile page", () => {
  it("shows a loading state, then the player header with avatar, level and XP", async () => {
    let resolve!: (v: ProfileOverview) => void;
    profileApi.overview.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderPage();
    expect(screen.getByLabelText("Завантаження профілю")).toBeInTheDocument();
    resolve(overview());

    expect(await screen.findByRole("heading", { name: "Vitalii G" })).toBeInTheDocument();
    expect(screen.getByAltText("Аватар гравця")).toHaveAttribute("src", "http://localhost:3000/api/avatars/presets/fox.svg");
    expect(screen.getByText("LEVEL 3")).toBeInTheDocument();
    const level = screen.getByLabelText("Рівень 3");
    expect(within(level).getByText(/\/ 600 XP/)).toBeInTheDocument();
    expect(within(level).getByText("Ще 150 XP до рівня 4")).toBeInTheDocument();
    expect(within(level).getByText("50.0% рівня")).toBeInTheDocument();
    expect(profileApi.overview).toHaveBeenCalledWith(expect.any(String));
  });

  it("shows records with placeholders and statistics cards for all games", async () => {
    profileApi.overview.mockResolvedValue(overview());
    renderPage();
    await screen.findByRole("heading", { name: "Vitalii G" });

    const ms = screen.getByLabelText("Рекорди: Minesweeper (Сапер)");
    expect(within(ms).getByText("1 хв 1 с")).toBeInTheDocument();
    expect(within(ms).getByText("1 · Beginner")).toBeInTheDocument();
    expect(within(ms).getByText("спроба №3")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Рекорди: CubeLines")).getByText("Ще немає рекорду")).toBeInTheDocument();

    for (const title of ["CubeLines", "Snake", "Minesweeper (Сапер)", "2048", "Memory Game", "Space Shooter", "Tennis Breakout", "DotHunter", "Sudoku", "Simon Says", "Pinball", "Tower Defense"]) {
      expect(screen.getByLabelText(`Статистика: ${title}`)).toBeInTheDocument();
    }
    const snake = screen.getByLabelText("Статистика: Snake");
    expect(within(snake).getByText("Найдовша змійка").nextSibling).toHaveTextContent("31");
    expect(within(snake).getByText("Зібрано їжі").nextSibling).toHaveTextContent("54");
    expect(within(screen.getByLabelText("Статистика: Minesweeper (Сапер)")).getByText("Відсоток перемог").nextSibling).toHaveTextContent("75%");
    expect(within(screen.getByLabelText("Статистика: 2048")).getByText("Ще не грали")).toBeInTheDocument();

    expect(screen.getByTestId("xp-chart")).toBeInTheDocument();
    expect(screen.getByTestId("activity-chart")).toBeInTheDocument();
    expect(screen.getByLabelText("Перемоги 3, поразки 1")).toBeInTheDocument();
    expect(await screen.findByText("+72 XP")).toBeInTheDocument();
  });

  it("filters achievements by status and category", async () => {
    profileApi.overview.mockResolvedValue(overview());
    renderPage();
    const grid = await screen.findByLabelText("Veteran — У процесі");
    expect(within(grid).getByText("12 / 500")).toBeInTheDocument();
    const section = grid.closest(".profile-card") as HTMLElement;

    fireEvent.click(within(section).getByText("Отримані"));
    await waitFor(() => expect(within(section).queryByLabelText("Veteran — У процесі")).not.toBeInTheDocument());
    expect(within(section).getByLabelText("First Steps — Отримано")).toBeInTheDocument();

    fireEvent.click(within(section).getByText("Загальні"));
    expect(within(section).queryByLabelText("First Apple — Отримано")).not.toBeInTheDocument();
    expect(within(section).getByLabelText("Veteran — У процесі")).toBeInTheDocument();
  });

  it("welcomes a new player instead of empty widgets", async () => {
    profileApi.overview.mockResolvedValue(overview({
      progress: levelProgress(0),
      stats: { ...overview().stats, totalGames: 0, totalWins: 0, totalLosses: 0, winRate: null, totalXp: 0, level: 1, achievementsUnlocked: 0, gamesPlayed: 0, activeDays: 0, recordsSet: 0 },
      games: CODES.map((c) => gameStats(c)), records: [], recentAchievements: [], xpTimeline: [],
    }));
    profileApi.activity.mockResolvedValue({ rows: [], total: 0, page: 1, limit: 5 });
    renderPage();
    expect(await screen.findByText(/Ласкаво просимо до Arcade Center/)).toBeInTheDocument();
    expect(screen.getByText("LEVEL 1")).toBeInTheDocument();
    expect(screen.getAllByText("Ще не грали")).toHaveLength(CODES.length);
    expect(await screen.findByText("Ще немає зіграних партій")).toBeInTheDocument();
  });

  it("shows an error with retry when the profile can't be loaded", async () => {
    profileApi.overview.mockRejectedValueOnce({ error: { code: "INTERNAL_ERROR", message: "boom" } });
    renderPage();
    expect(await screen.findByText("Профіль недоступний")).toBeInTheDocument();
    profileApi.overview.mockResolvedValueOnce(overview());
    fireEvent.click(screen.getByRole("button", { name: "Спробувати ще раз" }));
    expect(await screen.findByRole("heading", { name: "Vitalii G" })).toBeInTheDocument();
  });

  it("keeps the page usable when only the achievements request fails (partial data)", async () => {
    profileApi.overview.mockResolvedValue(overview());
    profileApi.achievements.mockRejectedValue(new Error("down"));
    renderPage();
    expect(await screen.findByText("Не вдалося завантажити досягнення.")).toBeInTheDocument();
    expect(screen.getByText("LEVEL 3")).toBeInTheDocument();
  });

  it("falls back to a placeholder avatar and celebrates a level gained since the last visit", async () => {
    localStorage.setItem("profile:7:seen-level", "2");
    profileApi.overview.mockResolvedValue(overview({ player: { ...overview().player, avatar: null } }));
    renderPage();
    await screen.findByRole("heading", { name: "Vitalii G" });
    expect(screen.queryByAltText("Аватар гравця")).not.toBeInTheDocument();
    expect(await screen.findByText("Новий рівень!")).toBeInTheDocument();
    expect(localStorage.getItem("profile:7:seen-level")).toBe("3");
  });
});

describe("selectAchievements", () => {
  it("sorts by rarity and by unlock date", () => {
    expect(selectAchievements(ACHIEVEMENTS, "all", "all", "rarity").map((a) => a.code)).toEqual(["veteran", "expert", "first_steps", "first_apple"]);
    expect(selectAchievements(ACHIEVEMENTS, "all", "all", "date").map((a) => a.code).slice(0, 2)).toEqual(["first_apple", "first_steps"]);
    expect(selectAchievements(ACHIEVEMENTS, "games", "snake", "default").map((a) => a.code)).toEqual(["first_apple"]);
    expect(selectAchievements(ACHIEVEMENTS, "locked", "all", "default").map((a) => a.code)).toEqual(["veteran", "expert"]);
  });
});
