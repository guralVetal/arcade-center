import { Router } from "express";
import { ExchangeHistoryQuery } from "@pkg/shared";
import { exchangeService } from "./service.js";
import "./openapi.js";

export function exchangeRouter(): Router {
  const r = Router();

  r.get("/", async (req, res, next) => {
    try {
      const q = ExchangeHistoryQuery.parse(req.query);
      res.json(await exchangeService.history(q.start, q.end, q.valcode));
    } catch (e) { next(e); }
  });

  r.get("/current",    async (_req, res, next) => { try { res.json(await exchangeService.current()); }    catch (e) { next(e); }});
  r.get("/pryvat24",   async (_req, res, next) => { try { res.json(await exchangeService.pryvat24()); }   catch (e) { next(e); }});
  r.get("/pryvatbank", async (_req, res, next) => { try { res.json(await exchangeService.pryvatbank()); } catch (e) { next(e); }});

  return r;
}
