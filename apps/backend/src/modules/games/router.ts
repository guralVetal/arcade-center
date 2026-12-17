import { Router, type Request } from "express";
import {
  GameCodeParams,
  GameResultsQuery,
  GameStatisticsQuery,
  LeaderboardMeQuery,
  LeaderboardQuery,
  type GameCode,
} from "@pkg/shared";
import { NotFoundError, UnauthorizedError } from "../../lib/http-errors.js";
import type { GamesService } from "./service.js";
import "./openapi.js";

const emailOf = (req: Request): string => {
  const email = req.user?.email;
  if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
  return email;
};

/** Optional active-game slot of a resumable game (e.g. ?slot=daily). */
const slotOf = (req: Request): string | undefined => {
  const v = req.query.slot;
  return typeof v === "string" && /^[a-z]{1,20}$/i.test(v) ? v : undefined;
};

const gameOf = (req: Request): GameCode => {
  const parsed = GameCodeParams.safeParse(req.params);
  if (!parsed.success) throw new NotFoundError("Unknown game");
  return parsed.data.gameCode;
};

/** Mounted at /api/games behind auth — every route works on the caller's own data only. */
export function gamesRouter(svc: GamesService, extra: { sudoku?: Router } = {}): Router {
  const r = Router();
  // Game-specific endpoints (mounted before the generic `/:gameCode/...` routes).
  if (extra.sudoku) r.use("/sudoku", extra.sudoku);

  r.post("/:gameCode/sessions", async (req, res, next) => {
    try {
      res.status(201).json(await svc.startSession(emailOf(req), gameOf(req), req.body));
    } catch (e) { next(e); }
  });

  // Resumable games: the caller's single unfinished game (progress is kept apart from results).
  r.get("/:gameCode/session", async (req, res, next) => {
    try {
      res.json({ session: await svc.getActiveSession(emailOf(req), gameOf(req), new Date(), slotOf(req)) });
    } catch (e) { next(e); }
  });

  r.post("/:gameCode/session", async (req, res, next) => {
    try {
      res.json(await svc.saveProgress(emailOf(req), gameOf(req), req.body));
    } catch (e) { next(e); }
  });

  r.delete("/:gameCode/session", async (req, res, next) => {
    try {
      res.json(await svc.abandonActiveSession(emailOf(req), gameOf(req), slotOf(req)));
    } catch (e) { next(e); }
  });

  r.post("/:gameCode/results", async (req, res, next) => {
    try {
      res.status(201).json(await svc.submitResult(emailOf(req), gameOf(req), req.body));
    } catch (e) { next(e); }
  });

  r.get("/:gameCode/results/me", async (req, res, next) => {
    try {
      const q = GameResultsQuery.parse(req.query);
      res.json(await svc.myResults(emailOf(req), gameOf(req), q.page, q.limit, { period: q.period, difficulty: q.difficulty, theme: q.theme, mode: q.mode }));
    } catch (e) { next(e); }
  });

  r.get("/:gameCode/statistics/me", async (req, res, next) => {
    try {
      const q = GameStatisticsQuery.parse(req.query);
      res.json(await svc.myStatistics(emailOf(req), gameOf(req), { period: q.period, difficulty: q.difficulty, theme: q.theme, mode: q.mode }));
    } catch (e) { next(e); }
  });

  r.get("/:gameCode/achievements/me", async (req, res, next) => {
    try {
      res.json(await svc.myAchievements(emailOf(req), gameOf(req)));
    } catch (e) { next(e); }
  });

  r.get("/:gameCode/leaderboard", async (req, res, next) => {
    try {
      const q = LeaderboardQuery.parse(req.query);
      res.json(await svc.leaderboard(emailOf(req), gameOf(req), q.limit, { period: q.period, difficulty: q.difficulty, mode: q.mode, rankBy: q.rankBy }));
    } catch (e) { next(e); }
  });

  r.get("/:gameCode/leaderboard/me", async (req, res, next) => {
    try {
      const q = LeaderboardMeQuery.parse(req.query);
      res.json(await svc.leaderboardMe(emailOf(req), gameOf(req), { period: q.period, difficulty: q.difficulty, mode: q.mode, rankBy: q.rankBy }));
    } catch (e) { next(e); }
  });

  return r;
}
