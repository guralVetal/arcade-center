import { describe, it, expect } from "vitest";
import { pickWeatherIcon } from "./weather-icon.js";

describe("pickWeatherIcon", () => {
  it("returns clear-day / clear-night for weatherId 800 by icon suffix", () => {
    expect(pickWeatherIcon({ iconCode: "01d", weatherId: 800 })).toBe("clear-day");
    expect(pickWeatherIcon({ iconCode: "01n", weatherId: 800 })).toBe("clear-night");
  });

  it("returns partly-cloudy for few clouds (801)", () => {
    expect(pickWeatherIcon({ iconCode: "02d", weatherId: 801 })).toBe("partly-cloudy-day");
    expect(pickWeatherIcon({ iconCode: "02n", weatherId: 801 })).toBe("partly-cloudy-night");
  });

  it("returns cloudy for scattered clouds (802)", () => {
    expect(pickWeatherIcon({ iconCode: "03d", weatherId: 802 })).toBe("cloudy");
  });

  it("returns overcast-day / overcast-night for broken/overcast clouds (803, 804)", () => {
    expect(pickWeatherIcon({ iconCode: "04d", weatherId: 803 })).toBe("overcast-day");
    expect(pickWeatherIcon({ iconCode: "04n", weatherId: 804 })).toBe("overcast-night");
  });

  it("maps drizzle (300-321) to drizzle", () => {
    expect(pickWeatherIcon({ iconCode: "09d", weatherId: 300 })).toBe("drizzle");
    expect(pickWeatherIcon({ iconCode: "09d", weatherId: 321 })).toBe("drizzle");
  });

  it("maps light/moderate rain (500, 501, 520-531) to rain", () => {
    expect(pickWeatherIcon({ iconCode: "10d", weatherId: 500 })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "10d", weatherId: 501 })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "09d", weatherId: 520 })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "09d", weatherId: 531 })).toBe("rain");
  });

  it("maps heavy/extreme rain (502-504) to extreme-rain", () => {
    expect(pickWeatherIcon({ iconCode: "10d", weatherId: 502 })).toBe("extreme-rain");
    expect(pickWeatherIcon({ iconCode: "10d", weatherId: 504 })).toBe("extreme-rain");
  });

  it("maps freezing rain (511) and rain/snow mixes (611-616) to sleet", () => {
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 511 })).toBe("sleet");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 611 })).toBe("sleet");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 616 })).toBe("sleet");
  });

  it("maps light snow (600, 612, 620) to snowflake", () => {
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 600 })).toBe("snowflake");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 612 })).toBe("snowflake");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 620 })).toBe("snowflake");
  });

  it("maps moderate snow (601, 621) to snow", () => {
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 601 })).toBe("snow");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 621 })).toBe("snow");
  });

  it("maps heavy snow (602, 622) to extreme-snow", () => {
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 602 })).toBe("extreme-snow");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 622 })).toBe("extreme-snow");
  });

  it("maps thunderstorm-without-rain (210-221) to thunderstorms", () => {
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 210 })).toBe("thunderstorms");
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 221 })).toBe("thunderstorms");
  });

  it("maps thunderstorm-with-rain/drizzle (200-202, 230-232) to thunderstorms-rain", () => {
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 200 })).toBe("thunderstorms-rain");
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 202 })).toBe("thunderstorms-rain");
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 230 })).toBe("thunderstorms-rain");
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 232 })).toBe("thunderstorms-rain");
  });

  it("maps fog (741) to fog and mist/smoke/haze/dust to mist/haze", () => {
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 741 })).toBe("fog");
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 701 })).toBe("mist");
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 711 })).toBe("haze");
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 721 })).toBe("haze");
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 761 })).toBe("haze");
  });

  it("maps squall (771) and tornado (781)", () => {
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 771 })).toBe("wind");
    expect(pickWeatherIcon({ iconCode: "50d", weatherId: 781 })).toBe("tornado");
  });

  it("overrides to wind when gusts >= 14 m/s on otherwise mild conditions (>= 800)", () => {
    expect(pickWeatherIcon({ iconCode: "01d", weatherId: 800, windGust: 14 })).toBe("wind");
    expect(pickWeatherIcon({ iconCode: "02d", weatherId: 801, windGust: 20 })).toBe("wind");
    expect(pickWeatherIcon({ iconCode: "04d", weatherId: 804, windGust: 14 })).toBe("wind");
  });

  it("overrides to wind when sustained windSpeed >= 11 m/s on mild conditions", () => {
    expect(pickWeatherIcon({ iconCode: "01d", weatherId: 800, windSpeed: 11 })).toBe("wind");
  });

  it("does NOT override to wind when precipitation is present", () => {
    expect(pickWeatherIcon({ iconCode: "10d", weatherId: 500, windGust: 30 })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "13d", weatherId: 601, windGust: 30 })).toBe("snow");
    expect(pickWeatherIcon({ iconCode: "11d", weatherId: 200, windGust: 30 })).toBe("thunderstorms-rain");
  });

  it("falls back to icon-code groups when weatherId is missing", () => {
    expect(pickWeatherIcon({ iconCode: "01d" })).toBe("clear-day");
    expect(pickWeatherIcon({ iconCode: "02n" })).toBe("partly-cloudy-night");
    expect(pickWeatherIcon({ iconCode: "03d" })).toBe("cloudy");
    expect(pickWeatherIcon({ iconCode: "04d" })).toBe("overcast-day");
    expect(pickWeatherIcon({ iconCode: "09d" })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "10n" })).toBe("rain");
    expect(pickWeatherIcon({ iconCode: "11d" })).toBe("thunderstorms");
    expect(pickWeatherIcon({ iconCode: "13d" })).toBe("snow");
    expect(pickWeatherIcon({ iconCode: "50d" })).toBe("fog");
  });

  it("falls back to clear-day when nothing is provided", () => {
    expect(pickWeatherIcon({})).toBe("clear-day");
  });
});
