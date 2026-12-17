import { describe, it, expect } from "vitest";
import { aggregateForecastByDay } from "./forecast.js";

const buildList = (startUnixUtc: number, count: number, baseTemp = 5) =>
  Array.from({ length: count }, (_, i) => {
    const dt = startUnixUtc + i * 3 * 3600;
    return {
      dt,
      main: {
        temp: baseTemp + i,
        temp_min: baseTemp + i - 0.5,
        temp_max: baseTemp + i + 0.5,
      },
      weather: [
        i % 2 === 0
          ? { id: 800, icon: "01d" }
          : { id: 500, icon: "10d" },
      ],
      wind: { speed: 3 + i * 0.5, gust: i % 2 === 0 ? 6 : 18 },
    };
  });

describe("aggregateForecastByDay", () => {
  it("groups by local date, returns at most 5 days", () => {
    const list = buildList(Date.UTC(2026, 0, 1) / 1000, 40);
    const out = aggregateForecastByDay(list, 0);
    expect(out).toHaveLength(5);
    expect(out[0]!.date).toBe("2026-01-01");
    expect(out[4]!.date).toBe("2026-01-05");
  });

  it("computes tempMin and tempMax across the day's points", () => {
    const list = buildList(Date.UTC(2026, 0, 1) / 1000, 8);
    const out = aggregateForecastByDay(list, 0);
    expect(out[0]!.tempMin).toBeCloseTo(4.5);
    expect(out[0]!.tempMax).toBeCloseTo(12.5);
  });

  it("picks icon, weatherId and gust from the point closest to local 12:00", () => {
    const list = buildList(Date.UTC(2026, 0, 1) / 1000, 8);
    // tzOffset = +3h => local 12:00 corresponds to UTC 09:00, index 3 (odd) => "10d"
    const out = aggregateForecastByDay(list, 3 * 3600);
    expect(out[0]!.iconCode).toBe("10d");
    expect(out[0]!.weatherId).toBe(500);
    expect(out[0]!.windGust).toBe(18);
    expect(out[0]!.windSpeed).toBe(4.5);
  });

  it("uses tzOffset=0 default when undefined", () => {
    const list = buildList(Date.UTC(2026, 0, 1) / 1000, 8);
    const out = aggregateForecastByDay(list, 0);
    // local 12:00 = UTC 12:00, index 4 (even) => "01d", id 800, gust 6
    expect(out[0]!.iconCode).toBe("01d");
    expect(out[0]!.weatherId).toBe(800);
    expect(out[0]!.windGust).toBe(6);
  });

  it("formats dayShort as English three-letter weekday", () => {
    const list = buildList(Date.UTC(2026, 0, 1) / 1000, 8);
    const out = aggregateForecastByDay(list, 0);
    expect(out[0]!.dayShort).toBe("Thu");
  });

  it("returns empty array for empty input", () => {
    expect(aggregateForecastByDay([], 0)).toEqual([]);
  });
});
