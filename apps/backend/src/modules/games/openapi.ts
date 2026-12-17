import {
  GameCodeParams,
  GameResultsPageSchema,
  GameResultsQuery,
  GameSessionSchema,
  GameStatisticsSchema,
  LeaderboardMeQuery,
  LeaderboardMeSchema,
  LeaderboardQuery,
  LeaderboardSchema,
  GameAchievementsSchema,
  GameStatisticsQuery,
  SavedGameResultSchema,
  SnakeResultInput,
  MinesweeperResultInput,
  MinesweeperSessionInput,
  Game2048ResultInput,
  Game2048SessionInput,
  MemoryResultInput,
  MemorySessionInput,
  SpaceShooterResultInput,
  SpaceShooterSessionInput,
  TennisBreakoutResultInput,
  TennisBreakoutSessionInput,
  DotHunterResultInput,
  DotHunterSessionInput,
  SudokuResultInput,
  SudokuSessionInput,
  SimonSaysResultInput,
  SimonSaysSessionInput,
  PinballResultInput,
  PinballSessionInput,
  TowerDefenseResultInput,
  TowerDefenseSessionInput,
  SudokuCalendarQuery,
  SudokuCalendarSchema,
  SudokuDailyInfoSchema,
  SudokuDailyQuery,
  ActiveGameSessionSchema,
  GameProgressInput,
  SnakeSessionInput,
  CubeLinesResultInput,
  CubeLinesSessionInput,
} from "@pkg/shared";
import { z } from "zod";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["games"];
const security = [{ bearerAuth: [] }];
const params = GameCodeParams;
// The body shape depends on {gameCode}.
const sessionBody = z.union([CubeLinesSessionInput, SnakeSessionInput, MinesweeperSessionInput, Game2048SessionInput, MemorySessionInput, SpaceShooterSessionInput, TennisBreakoutSessionInput, DotHunterSessionInput, SudokuSessionInput, SimonSaysSessionInput, PinballSessionInput, TowerDefenseSessionInput]);
const resultBody = z.union([CubeLinesResultInput, SnakeResultInput, MinesweeperResultInput, Game2048ResultInput, MemoryResultInput, SpaceShooterResultInput, TennisBreakoutResultInput, DotHunterResultInput, SudokuResultInput, SimonSaysResultInput, PinballResultInput, TowerDefenseResultInput]);

registry.registerPath({
  method: "post",
  path: "/games/{gameCode}/sessions",
  tags,
  security,
  summary: "Start a game session (server issues the random seed)",
  request: {
    params,
    body: { content: { "application/json": { schema: sessionBody } } },
  },
  responses: {
    201: jsonResponse(GameSessionSchema, "Created session"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "post",
  path: "/games/{gameCode}/results",
  tags,
  security,
  summary: "Submit a finished game; the server replays the event log and stores the verified result",
  request: {
    params,
    body: { content: { "application/json": { schema: resultBody } } },
  },
  responses: {
    201: jsonResponse(SavedGameResultSchema, "Stored result"),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/results/me",
  tags,
  security,
  summary: "Caller's game history (newest first)",
  request: { params, query: GameResultsQuery },
  responses: {
    200: jsonResponse(GameResultsPageSchema, "Page of results"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/statistics/me",
  tags,
  security,
  summary: "Caller's aggregated statistics for a period",
  request: { params, query: GameStatisticsQuery },
  responses: {
    200: jsonResponse(GameStatisticsSchema, "Statistics"),
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/leaderboard",
  tags,
  security,
  summary: "Top players by best score",
  request: { params, query: LeaderboardQuery },
  responses: {
    200: jsonResponse(LeaderboardSchema, "Leaderboard"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/leaderboard/me",
  tags,
  security,
  summary: "Caller's position in the leaderboard",
  request: { params, query: LeaderboardMeQuery },
  responses: {
    200: jsonResponse(LeaderboardMeSchema, "Caller's entry (null if no games in the period)"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/achievements/me",
  tags,
  security,
  summary: "All achievements of the game with the caller's unlock state",
  request: { params },
  responses: {
    200: jsonResponse(GameAchievementsSchema, "Achievements"),
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/{gameCode}/session",
  tags,
  security,
  summary: "The caller's unfinished game with saved progress (resumable games, e.g. 2048)",
  request: { params },
  responses: {
    200: jsonResponse(z.object({ session: ActiveGameSessionSchema.nullable() }), "Active session or null"),
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: "post",
  path: "/games/{gameCode}/session",
  tags,
  security,
  summary: "Save progress of the unfinished game (the log is replayed and validated)",
  request: { params, body: { content: { "application/json": { schema: GameProgressInput } } } },
  responses: {
    200: jsonResponse(z.object({ savedAt: z.string(), summary: z.record(z.unknown()) }), "Saved"),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: "delete",
  path: "/games/{gameCode}/session",
  tags,
  security,
  summary: "Abandon the unfinished game (no result is recorded)",
  request: { params },
  responses: {
    200: jsonResponse(z.object({ abandoned: z.number().int() }), "Number of abandoned sessions"),
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/sudoku/daily",
  tags,
  security,
  summary: "Daily Sudoku of a UTC day (default today): status, own result, rank and leaderboard",
  request: { query: SudokuDailyQuery },
  responses: {
    200: jsonResponse(SudokuDailyInfoSchema, "Daily Sudoku"),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: "get",
  path: "/games/sudoku/daily/calendar",
  tags,
  security,
  summary: "Daily Sudoku history of a month (default: current UTC month)",
  request: { query: SudokuCalendarQuery },
  responses: {
    200: jsonResponse(SudokuCalendarSchema, "Calendar"),
    ...errorResponses(400, 401, 403),
  },
});
