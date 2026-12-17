import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { weatherRouter, radarTileRouter } from "./router.js";
import { errorMiddleware } from "../../middleware/error.js";
import type { WeatherService } from "./service.js";

const buildJsonApp = (svc: Partial<WeatherService>) => {
  const app = express();
  app.use(express.json());
  app.use("/api/weather", weatherRouter(svc as WeatherService));
  app.use(errorMiddleware(false));
  return app;
};

const buildTileApp = (svc: Pick<WeatherService, "tile">) => {
  const app = express();
  app.use("/api/weather/radar-tile", radarTileRouter(svc));
  app.use(errorMiddleware(false));
  return app;
};

describe("GET /api/weather/air-pollution", () => {
  beforeEach(() => vi.clearAllMocks());

  it("forwards lat/lon to the service and returns its result", async () => {
    const airPollution = vi.fn().mockResolvedValue({ list: [{ main: { aqi: 2 } }] });
    const res = await request(buildJsonApp({ airPollution }))
      .get("/api/weather/air-pollution")
      .query({ lat: "49.79", lon: "24.02" });
    expect(res.status).toBe(200);
    expect(airPollution).toHaveBeenCalledWith(49.79, 24.02);
    expect(res.body).toEqual({ list: [{ main: { aqi: 2 } }] });
  });

  it("rejects missing coords with 400", async () => {
    const airPollution = vi.fn();
    const res = await request(buildJsonApp({ airPollution }))
      .get("/api/weather/air-pollution");
    expect(res.status).toBe(400);
    expect(airPollution).not.toHaveBeenCalled();
  });
});

describe("GET /api/weather/radar-tile/:layer/:z/:x/:y", () => {
  beforeEach(() => vi.clearAllMocks());

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]); // PNG magic; the body is opaque to us

  it("returns the tile bytes with image/png and a 10-min cache header", async () => {
    const tile = vi.fn().mockResolvedValue(png.buffer);
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/4/8/5");
    expect(tile).toHaveBeenCalledWith("precipitation_new", 4, 8, 5);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^image\/png/);
    expect(res.headers["cache-control"]).toBe("public, max-age=600");
  });

  it("rejects an unknown layer with 400", async () => {
    const tile = vi.fn();
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/something_evil/4/8/5");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });

  it("rejects non-integer z with 400", async () => {
    const tile = vi.fn();
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/abc/8/5");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });

  it("rejects out-of-range x for the given zoom with 400", async () => {
    const tile = vi.fn();
    // z=2 => valid x range is 0..3, so x=4 is out of range
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/2/4/0");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });

  it("returns 502 with empty body when upstream throws", async () => {
    const tile = vi.fn().mockRejectedValue(Object.assign(new Error("upstream"), { status: 500 }));
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/4/8/5");
    expect(res.status).toBe(502);
    expect(res.text).toBe("");
  });

  it("rejects out-of-range y for the given zoom with 400", async () => {
    const tile = vi.fn();
    // z=2 => valid y range is 0..3, so y=4 is out of range
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/2/0/4");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });

  it("rejects z = 21 (above max zoom) with 400", async () => {
    const tile = vi.fn();
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/21/0/0");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });

  it("rejects hex notation in coordinates with 400", async () => {
    const tile = vi.fn();
    // "0x8" was previously accepted as 8 by Number(); the regex guard rejects it.
    const res = await request(buildTileApp({ tile }))
      .get("/api/weather/radar-tile/precipitation_new/4/0x8/5");
    expect(res.status).toBe(400);
    expect(tile).not.toHaveBeenCalled();
  });
});
