import { describe, it, expect } from "vitest";
import { WeatherQuery } from "./weather.js";
describe("WeatherQuery", () => {
  it("coerces strings to numbers", () => {
    expect(WeatherQuery.parse({ lat: "49.78", lon: "24.01" }))
      .toEqual({ lat: 49.78, lon: 24.01 });
  });
  it("accepts negative coordinates", () => {
    expect(WeatherQuery.parse({ lat: "-49.78", lon: "-24.01" }))
      .toEqual({ lat: -49.78, lon: -24.01 });
  });
  it("rejects non-numeric", () => {
    expect(() => WeatherQuery.parse({ lat: "abc", lon: "24" })).toThrow();
  });
  it("rejects empty-string lat (no Null-Island silent default)", () => {
    expect(() => WeatherQuery.parse({ lat: "", lon: "24" })).toThrow();
  });
  it("rejects empty-string lon", () => {
    expect(() => WeatherQuery.parse({ lat: "24", lon: "" })).toThrow();
  });
  it("rejects Infinity", () => {
    expect(() => WeatherQuery.parse({ lat: "Infinity", lon: "24" })).toThrow();
  });
  it("rejects NaN", () => {
    expect(() => WeatherQuery.parse({ lat: "NaN", lon: "24" })).toThrow();
  });
  it("rejects missing fields", () => {
    expect(() => WeatherQuery.parse({})).toThrow();
  });
});
