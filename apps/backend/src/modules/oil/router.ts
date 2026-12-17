import { Router } from "express";
import { OilHistoryQuery } from "@pkg/shared";
import type { OilService } from "./service.js";
import "./openapi.js";

export function oilRouter(svc: OilService): Router {
  const r = Router();

  r.get("/", async (req, res, next) => {
    try {
      const q = OilHistoryQuery.parse(req.query);
      res.json(await svc.history(q.mark, q.start_day, q.end_day));
    } catch (e) { next(e); }
  });

  // Legacy name: parses ALL oil marks (brent/urals/wti). Kept for frontend compat.
  r.post("/parse-brent", async (_req, res, next) => {
    try { res.json(await svc.parseAll()); } catch (e) { next(e); }
  });

  return r;
}
