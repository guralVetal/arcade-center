import { Router } from "express";
import { WeatherQuery } from "@pkg/shared";
import type { WeatherService } from "./service.js";
import "./openapi.js";

const ALLOWED_TILE_LAYERS = new Set([
  "precipitation_new",
  "clouds_new",
  "temp_new",
  "wind_new",
]);

export function weatherRouter(svc: WeatherService): Router {
  const r = Router();

  r.get("/current", async (req, res, next) => {
    try { const { lat, lon } = WeatherQuery.parse(req.query); res.json(await svc.current(lat, lon)); }
    catch (e) { next(e); }
  });

  r.get("/forecast", async (req, res, next) => {
    try { const { lat, lon } = WeatherQuery.parse(req.query); res.json(await svc.forecast(lat, lon)); }
    catch (e) { next(e); }
  });

  r.get("/air-pollution", async (req, res, next) => {
    try { const { lat, lon } = WeatherQuery.parse(req.query); res.json(await svc.airPollution(lat, lon)); }
    catch (e) { next(e); }
  });

  return r;
}

// Public router — Leaflet's <TileLayer> issues plain <img> requests that don't
// carry Authorization headers, and tile contents are public weather imagery
// (no per-user state, no PII), so this is intentionally mounted without auth.
export function radarTileRouter(svc: Pick<WeatherService, "tile">): Router {
  const r = Router();

  r.get("/:layer/:z/:x/:y", async (req, res) => {
    const { layer } = req.params;
    if (!ALLOWED_TILE_LAYERS.has(layer)) {
      res.status(400).json({ error: "Unknown tile layer" });
      return;
    }
    const isPlainNonNegInt = (s: string) => /^(0|[1-9]\d*)$/.test(s);
    if (!isPlainNonNegInt(req.params.z) ||
        !isPlainNonNegInt(req.params.x) ||
        !isPlainNonNegInt(req.params.y)) {
      res.status(400).json({ error: "Invalid tile coordinate" });
      return;
    }
    const z = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);
    if (z > 20) {
      res.status(400).json({ error: "Invalid zoom" });
      return;
    }
    const max = Math.pow(2, z);
    if (x >= max || y >= max) {
      res.status(400).json({ error: "Tile out of range for zoom" });
      return;
    }
    try {
      const buf = await svc.tile(layer, z, x, y);
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "public, max-age=600");
      res.send(Buffer.from(buf));
    } catch {
      // Leaflet treats this as a missing tile and continues; deliberately empty body.
      res.status(502).end();
    }
  });

  return r;
}
