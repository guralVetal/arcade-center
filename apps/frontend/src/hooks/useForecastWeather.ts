import { useCallback } from "react";
import { api } from "../api/endpoints.js";
import { addForecastWeather } from "../store/slices/weatherData.js";
import { useAppDispatch } from "../store/hooks.js";

export interface LoadCityDataArgs {
  name: string;
  lat: number;
  lon: number;
}

export interface UseForecastWeatherResult {
  loadCityData: (args: LoadCityDataArgs) => void;
}

export const useForecastWeather = (): UseForecastWeatherResult => {
  const dispatch = useAppDispatch();

  const loadCityData = useCallback(
    ({ name, lat, lon }: LoadCityDataArgs) => {
      api.weather
        .forecast(lat, lon)
        .then((data) => {
          // The API response shape includes a `list` field carrying forecast points.
          // We pass it through verbatim to keep parity with the source app.
          const list = (data as unknown as { list?: unknown }).list;
          dispatch(addForecastWeather({ name, data: list }));
        })
        .catch((err) => {
          console.log(err);
        });
    },
    [dispatch]
  );

  return { loadCityData };
};
