import { Router } from "express";
import { CryptoQuery } from "@pkg/shared";
import type { FinanceService } from "./service.js";
import "./openapi.js";

export function financeRouter(svc: FinanceService): Router {
  const r = Router();
  r.get("/cryptocurrency", async (req, res, next) => {
    try { const q = CryptoQuery.parse(req.query); res.json(await svc.cryptocurrency(q.id, q.resolution)); }
    catch (e) { next(e); }
  });
  // /api/finance (root) — Yahoo time series. Frontend doesn't call it today; ported for parity.
  r.get("/", async (req, res, next) => {
    try {
      const symbol = String(req.query.symbol ?? "IBM");
      const region = String(req.query.region ?? "US");
      res.json(await svc.timeSeries(symbol, region));
    } catch (e) { next(e); }
  });
  return r;
}
