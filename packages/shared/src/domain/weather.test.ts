import { describe, it, expect } from "vitest";
import { AirPollutionSchema } from "./weather.js";

const sample = {
  coord: { lon: 24.02, lat: 49.79 },
  list: [
    {
      dt: 1714000000,
      main: { aqi: 2 },
      components: {
        co: 200.27, no: 0.0, no2: 0.95, o3: 67.95, so2: 0.65,
        pm2_5: 4.12, pm10: 7.34, nh3: 0.42,
      },
    },
  ],
};

describe("AirPollutionSchema", () => {
  it("accepts a representative OpenWeather payload", () => {
    expect(AirPollutionSchema.parse(sample)).toEqual(sample);
  });

  it("rejects payload missing list[0].main.aqi", () => {
    const bad = structuredClone(sample);
    // @ts-expect-error - intentionally malformed
    delete bad.list[0].main.aqi;
    expect(() => AirPollutionSchema.parse(bad)).toThrow();
  });

  it("rejects aqi out of 1..5", () => {
    const bad = structuredClone(sample);
    bad.list[0].main.aqi = 6;
    expect(() => AirPollutionSchema.parse(bad)).toThrow();
  });

  it("passes through unknown extra fields", () => {
    const withExtra = { ...sample, extra: "something" };
    expect(AirPollutionSchema.parse(withExtra)).toMatchObject(sample);
  });
});
