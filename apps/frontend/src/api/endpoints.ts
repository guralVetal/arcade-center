import { apiClient } from "./client.js";
import type {
  ExchangeHistoryQuery, NbuRate, NbuExchangePoint, PrivatRate,
  WeatherCurrent, WeatherForecast, AirPollution,
  CryptocurrencyHistory,
  OilHistoryQuery, OilPriceRow, OilMark,
  ExchangersHistoryQuery, ExchangersLatestQuery, ExchangerRow,
  UserRow, UpdateUserInput,
  AdminUsersListQuery, AdminUserPatch, AdminRolePatch, AdminBlockPatch,
  LoginEventsQuery, CronRunsQuery, AdminActionsQuery,
  GameCode, GameSession, GameResultsPage, GameStatistics, SavedGameResult,
  Leaderboard, LeaderboardMe, LeaderboardPeriod, CubeLinesSessionInput, SnakeSessionInput,
  GameResultInput, GameAchievements, Game2048SessionInput, ActiveGameSession, GameProgressInput,
  ProfileOverview, ProfileAchievements, ProfileActivityPage, ProfileProgress, AvatarPreset,
  SudokuCalendar,
  SudokuDailyInfo,
} from "@pkg/shared";

export type Page<T> = { rows: T[]; total: number };

export type LoginEventRow = {
  id: number; userid: number | null; email: string;
  at: string; ip: string | null; userAgent: string | null;
  success: boolean; reason: string | null;
};

export type CronRunRow = {
  id: number; jobName: string; startedAt: string; finishedAt: string | null;
  status: "running" | "success" | "failed";
  rowsAffected: number | null; error: string | null;
};

export type AdminActionRow = {
  id: number; at: string; action: string;
  payload: unknown;
  actorUserId: number | null; actorEmail: string | null;
  targetUserId: number | null; targetEmail: string | null;
};

export const api = {
  exchange: {
    history: (q: ExchangeHistoryQuery) => apiClient.get<NbuExchangePoint[]>("/api/exchange", { params: q }).then((r) => r.data),
    current:  () => apiClient.get<NbuRate[]>("/api/exchange/current").then((r) => r.data),
    pryvat24: () => apiClient.get<PrivatRate[]>("/api/exchange/pryvat24").then((r) => r.data),
    pryvatbank: () => apiClient.get<PrivatRate[]>("/api/exchange/pryvatbank").then((r) => r.data),
  },
  weather: {
    current:      (lat: number, lon: number) => apiClient.get<WeatherCurrent>("/api/weather/current",        { params: { lat, lon } }).then((r) => r.data),
    forecast:     (lat: number, lon: number) => apiClient.get<WeatherForecast>("/api/weather/forecast",      { params: { lat, lon } }).then((r) => r.data),
    airPollution: (lat: number, lon: number) => apiClient.get<AirPollution>("/api/weather/air-pollution",    { params: { lat, lon } }).then((r) => r.data),
  },
  finance: {
    cryptocurrency: (id: string) => apiClient.get<CryptocurrencyHistory>("/api/finance/cryptocurrency", { params: { id } }).then((r) => r.data),
  },
  oil: {
    history: (q: OilHistoryQuery) => apiClient.get<OilPriceRow[]>("/api/oil", { params: q }).then((r) => r.data),
    parseBrent: () => apiClient.post<unknown>("/api/oil/parse-brent").then((r) => r.data),
  },
  exchangersLviv: {
    history: (q: ExchangersHistoryQuery) => apiClient.get<ExchangerRow[]>("/api/exchangers_lviv/", { params: q }).then((r) => r.data),
    latest:  (q: ExchangersLatestQuery)  => apiClient.get<ExchangerRow[]>("/api/exchangers_lviv/latest", { params: q }).then((r) => r.data),
    parse:   () => apiClient.post<unknown>("/api/exchangers_lviv/parse").then((r) => r.data),
  },
  auth: {
    loginEvent: (body: { email: string; success: boolean; reason?: string }) =>
      apiClient.post("/api/auth/login-event", body).then((r) => r.data),
  },
  user: {
    byEmail: (email: string) => apiClient.get<UserRow[]>("/api/user", { params: { email } }).then((r) => r.data),
    me: () => apiClient.get<UserRow>("/api/user/me").then((r) => r.data),
    update: (patch: UpdateUserInput) => apiClient.patch<UserRow>("/api/user/me", patch).then((r) => r.data),
    uploadAvatar: (file: File) => {
      const fd = new FormData();
      fd.append("avatar", file);
      return apiClient
        .post<UserRow>("/api/user/me/avatar", fd, { headers: { "Content-Type": "multipart/form-data" } })
        .then((r) => r.data);
    },
  },
  games: {
    startSession: (game: GameCode, body: CubeLinesSessionInput | SnakeSessionInput | Game2048SessionInput | Record<string, unknown>) =>
      apiClient.post<GameSession>(`/api/games/${game}/sessions`, body).then((r) => r.data),
    submitResult: (game: GameCode, body: GameResultInput) =>
      apiClient.post<SavedGameResult>(`/api/games/${game}/results`, body).then((r) => r.data),
    myResults: (game: GameCode, q: { page?: number; limit?: number; period?: LeaderboardPeriod; difficulty?: number; theme?: string; mode?: string }) =>
      apiClient.get<GameResultsPage>(`/api/games/${game}/results/me`, { params: q }).then((r) => r.data),
    myStatistics: (game: GameCode, period: LeaderboardPeriod = "all", difficulty?: number, theme?: string, mode?: string) =>
      apiClient.get<GameStatistics>(`/api/games/${game}/statistics/me`, { params: { period, difficulty, theme, mode } }).then((r) => r.data),
    /** Resumable games: the unfinished game with its saved progress (or null). */
    /** `slot` picks one of several active games (e.g. Sudoku "classic" / "daily"). */
    activeSession: (game: GameCode, slot?: string) =>
      apiClient.get<{ session: ActiveGameSession | null }>(`/api/games/${game}/session`, slot ? { params: { slot } } : undefined).then((r) => r.data.session),
    saveProgress: (game: GameCode, body: GameProgressInput) =>
      apiClient.post<{ savedAt: string; summary: Record<string, unknown> }>(`/api/games/${game}/session`, body).then((r) => r.data),
    abandonSession: (game: GameCode, slot?: string) =>
      apiClient.delete<{ abandoned: number }>(`/api/games/${game}/session`, slot ? { params: { slot } } : undefined).then((r) => r.data),
    /** Daily Sudoku of a UTC day (today by default): status, own result, rank, leaderboard. */
    sudokuDaily: (date?: string) =>
      apiClient.get<SudokuDailyInfo>("/api/games/sudoku/daily", date ? { params: { date } } : undefined).then((r) => r.data),
    sudokuCalendar: (month?: string) =>
      apiClient.get<SudokuCalendar>("/api/games/sudoku/daily/calendar", month ? { params: { month } } : undefined).then((r) => r.data),
    myAchievements: (game: GameCode) =>
      apiClient.get<GameAchievements>(`/api/games/${game}/achievements/me`).then((r) => r.data),
    leaderboard: (game: GameCode, q: { period: LeaderboardPeriod; limit: 10 | 100; difficulty?: number; mode?: string; rankBy?: string }) =>
      apiClient.get<Leaderboard>(`/api/games/${game}/leaderboard`, { params: q }).then((r) => r.data),
    myRank: (game: GameCode, period: LeaderboardPeriod, difficulty?: number, mode?: string, rankBy?: string) =>
      apiClient.get<LeaderboardMe>(`/api/games/${game}/leaderboard/me`, { params: { period, difficulty, mode, rankBy } }).then((r) => r.data),
  },
  profile: {
    /** Everything the profile page shows at once (one aggregated request). */
    overview: (tz: string) => apiClient.get<ProfileOverview>("/api/profile/overview", { params: { tz } }).then((r) => r.data),
    achievements: () => apiClient.get<ProfileAchievements>("/api/profile/achievements").then((r) => r.data),
    activity: (q: { page?: number; limit?: number; game?: GameCode }) =>
      apiClient.get<ProfileActivityPage>("/api/profile/activity", { params: q }).then((r) => r.data),
    progress: () => apiClient.get<ProfileProgress>("/api/profile/progress").then((r) => r.data),
    setAvatarPreset: (preset: AvatarPreset) =>
      apiClient.put<{ avatar: string }>("/api/profile/avatar", { preset }).then((r) => r.data),
  },
  admin: {
    listUsers: (q: Partial<AdminUsersListQuery>) =>
      apiClient.get<Page<UserRow>>("/api/admin/users", { params: q }).then((r) => r.data),
    patchUser: (id: number, patch: AdminUserPatch) =>
      apiClient.patch<UserRow>(`/api/admin/users/${id}`, patch).then((r) => r.data),
    setRole: (id: number, body: AdminRolePatch) =>
      apiClient.patch<UserRow>(`/api/admin/users/${id}/role`, body).then((r) => r.data),
    setBlock: (id: number, body: AdminBlockPatch) =>
      apiClient.patch<UserRow>(`/api/admin/users/${id}/block`, body).then((r) => r.data),
    loginEvents: (q: Partial<LoginEventsQuery>) =>
      apiClient.get<Page<LoginEventRow>>("/api/admin/login-events", { params: q }).then((r) => r.data),
    cronRuns: (q: Partial<CronRunsQuery>) =>
      apiClient.get<Page<CronRunRow>>("/api/admin/cron-runs", { params: q }).then((r) => r.data),
    adminActions: (q: Partial<AdminActionsQuery>) =>
      apiClient.get<Page<AdminActionRow>>("/api/admin/admin-actions", { params: q }).then((r) => r.data),
  },
};
