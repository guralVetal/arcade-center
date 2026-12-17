import { useCallback, useEffect, useState } from "react";
import { api } from "../api/endpoints.js";
import { cities } from "../lib/temp-data.js";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";
import {
  addCurrentWeather,
  addForecastWeatherFull,
  addAirPollution,
} from "../store/slices/weatherData.js";

type Section = "current" | "forecast" | "airPollution";
type LoadingMap = Partial<Record<Section, boolean>>;
type ErrorMap = Partial<Record<Section, Error>>;

export interface UseWidgetWeatherResult {
  current: unknown;
  forecast: unknown;
  airPollution: unknown;
  loading: LoadingMap;
  errors: ErrorMap;
  refresh: () => void;
}

export function useWidgetWeather(cityName: string): UseWidgetWeatherResult {
  const dispatch = useAppDispatch();
  const current      = useAppSelector((s) => s.weatherData.currentWeather[cityName]);
  const forecast     = useAppSelector((s) => s.weatherData.forecastWeatherFull[cityName]);
  const airPollution = useAppSelector((s) => s.weatherData.airPollution[cityName]);

  const [loading, setLoading] = useState<LoadingMap>({});
  const [errors,  setErrors]  = useState<ErrorMap>({});

  const fetchAll = useCallback(() => {
    const city = cities.find((c) => c.name === cityName);
    if (!city) return;
    setLoading({ current: true, forecast: true, airPollution: true });
    setErrors({});

    const finish = (k: Section, err?: Error) => {
      setLoading((prev) => ({ ...prev, [k]: false }));
      if (err) setErrors((prev) => ({ ...prev, [k]: err }));
    };

    api.weather.current(city.lat, city.lon)
      .then((data) => dispatch(addCurrentWeather({ name: cityName, data })))
      .then(() => finish("current"))
      .catch((e: Error) => finish("current", e));

    api.weather.forecast(city.lat, city.lon)
      .then((data) => dispatch(addForecastWeatherFull({ name: cityName, data })))
      .then(() => finish("forecast"))
      .catch((e: Error) => finish("forecast", e));

    api.weather.airPollution(city.lat, city.lon)
      .then((data) => dispatch(addAirPollution({ name: cityName, data })))
      .then(() => finish("airPollution"))
      .catch((e: Error) => finish("airPollution", e));
  }, [cityName, dispatch]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { current, forecast, airPollution, loading, errors, refresh: fetchAll };
}
