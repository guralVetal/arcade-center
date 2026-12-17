import type { WeatherIconName } from "../assets/weather/index.js";

export type { WeatherIconName };

export interface PickIconInput {
  /** OpenWeather icon code, e.g. "01d", "10n", "50d". */
  iconCode?: string;
  /** OpenWeather condition id from `weather[0].id` (e.g. 800 = clear). */
  weatherId?: number;
  /** Wind gust in m/s, from `wind.gust`. */
  windGust?: number;
  /** Sustained wind speed in m/s, from `wind.speed`. */
  windSpeed?: number;
}

const WIND_GUST_THRESHOLD_M_S = 14; // ~50 km/h, Beaufort 7
const WIND_SPEED_THRESHOLD_M_S = 11; // ~40 km/h, Beaufort 6

const isDay = (iconCode: string | undefined): boolean =>
  iconCode ? iconCode.endsWith("d") : true;

const pickByWeatherId = (id: number, day: boolean): WeatherIconName | undefined => {
  // Thunderstorm 2xx
  if (id >= 200 && id < 300) {
    if ((id >= 200 && id <= 202) || (id >= 230 && id <= 232)) return "thunderstorms-rain";
    return "thunderstorms";
  }
  // Drizzle 3xx
  if (id >= 300 && id < 400) return "drizzle";
  // Rain 5xx
  if (id >= 500 && id < 600) {
    if (id === 511) return "sleet";
    if (id >= 502 && id <= 504) return "extreme-rain";
    return "rain";
  }
  // Snow 6xx
  if (id >= 600 && id < 700) {
    if (id === 600 || id === 612 || id === 620) return "snowflake";
    if (id === 602 || id === 622) return "extreme-snow";
    if (id === 611 || id === 613 || id === 615 || id === 616) return "sleet";
    return "snow";
  }
  // Atmosphere 7xx
  if (id >= 700 && id < 800) {
    if (id === 741) return "fog";
    if (id === 701) return "mist";
    if (id === 781) return "tornado";
    if (id === 771) return "wind";
    return "haze";
  }
  // Clear / clouds 8xx
  if (id === 800) return day ? "clear-day" : "clear-night";
  if (id === 801) return day ? "partly-cloudy-day" : "partly-cloudy-night";
  if (id === 802) return "cloudy";
  if (id === 803 || id === 804) return day ? "overcast-day" : "overcast-night";

  return undefined;
};

const pickByIconCode = (code: string | undefined, day: boolean): WeatherIconName => {
  if (!code) return "clear-day";
  const prefix = code.slice(0, 2);
  switch (prefix) {
    case "01":
      return day ? "clear-day" : "clear-night";
    case "02":
      return day ? "partly-cloudy-day" : "partly-cloudy-night";
    case "03":
      return "cloudy";
    case "04":
      return day ? "overcast-day" : "overcast-night";
    case "09":
    case "10":
      return "rain";
    case "11":
      return "thunderstorms";
    case "13":
      return "snow";
    case "50":
      return "fog";
    default:
      return "clear-day";
  }
};

const isMild = (id: number | undefined): boolean =>
  id === undefined || id >= 800;

export function pickWeatherIcon(input: PickIconInput): WeatherIconName {
  const { iconCode, weatherId, windGust, windSpeed } = input;
  const day = isDay(iconCode);

  const gusty =
    (windGust !== undefined && windGust >= WIND_GUST_THRESHOLD_M_S) ||
    (windSpeed !== undefined && windSpeed >= WIND_SPEED_THRESHOLD_M_S);
  if (gusty && isMild(weatherId)) return "wind";

  if (weatherId !== undefined) {
    const byId = pickByWeatherId(weatherId, day);
    if (byId) return byId;
  }
  return pickByIconCode(iconCode, day);
}
