import { openWeather } from "../../lib/external/openweather.js";
import type { AppEnv } from "../../config/env.js";

export function weatherService(env: AppEnv) {
  const ow = openWeather(env.OPEN_WEATHER_MAP_KEY);
  return {
    current:       (lat: number, lon: number) => ow.current(lat, lon),
    forecast:      (lat: number, lon: number) => ow.forecast(lat, lon),
    airPollution:  (lat: number, lon: number) => ow.airPollution(lat, lon),
    tile:          (layer: string, z: number, x: number, y: number) => ow.tile(layer, z, x, y),
  };
}
export type WeatherService = ReturnType<typeof weatherService>;
