import { Router } from "express";
import { ExchangersHistoryQuery, ExchangersLatestQuery } from "@pkg/shared";
import type { ExchangersService } from "./service.js";
import "./openapi.js";

export function exchangersRouter(svc: ExchangersService): Router {
  const r = Router();

  r.get("/", async (req, res, next) => {
    try {
      const q = ExchangersHistoryQuery.parse(req.query);
      const rows = await svc.history(q.currency, q.start_day, q.end_day);
      res.json(rows.map((row) => ({
        id: row.id,
        name: row.name,
        address: row.address,
        phone: row.phone,
        rating: row.rating,
        buy_rate: row.buyRate,
        sell_rate: row.sellRate,
        work_hours: row.workHours,
        updated_time: row.updatedTime,
        created_at: row.createdAt,
      })));
    } catch (e) { next(e); }
  });

  r.get("/latest", async (req, res, next) => {
    try {
      const q = ExchangersLatestQuery.parse(req.query);
      const rows = await svc.latest(q.currency);
      // db.execute returns a `QueryResult`; rows are at .rows
      res.json((rows as unknown as { rows: unknown[] }).rows);
    } catch (e) { next(e); }
  });

  r.post("/parse", async (_req, res, next) => {
    try { res.json(await svc.parse()); } catch (e) { next(e); }
  });

  return r;
}
