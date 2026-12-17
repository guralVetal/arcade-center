import { call } from "./_axios.js";

export function openWeather(apiKey: string) {
  const base = "https://api.openweathermap.org/data/2.5";
  const tileBase = "https://tile.openweathermap.org/map";
  return {
    current:  (lat: number, lon: number) =>
      call<unknown>({ url: `${base}/weather`,  params: { lat, lon, appid: apiKey, units: "metric" } }, "OpenWeather current"),
    forecast: (lat: number, lon: number) =>
      call<unknown>({ url: `${base}/forecast`, params: { lat, lon, appid: apiKey, units: "metric" } }, "OpenWeather forecast"),
    airPollution: (lat: number, lon: number) =>
      call<unknown>({ url: `${base}/air_pollution`, params: { lat, lon, appid: apiKey } }, "OpenWeather air_pollution"),
    tile: (layer: string, z: number, x: number, y: number) =>
      call<ArrayBuffer>(
        {
          url: `${tileBase}/${layer}/${z}/${x}/${y}.png`,
          params: { appid: apiKey },
          responseType: "arraybuffer",
        },
        "OpenWeather tile",
      ),
  };
}
