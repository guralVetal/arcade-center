import { useMemo } from "react";
import { Skeleton } from "antd";
import { aggregateForecastByDay, type ForecastPoint } from "../../../lib/forecast.js";
import { WeatherIcon } from "./WeatherIcon.js";

interface Props {
  forecast?: { list?: ForecastPoint[]; city?: { timezone?: number } };
  loading?: boolean;
  error?: Error;
  onRetry: () => void;
}

export const WeeklyForecastCard = ({ forecast, loading, error, onRetry }: Props) => {
  const days = useMemo(() => {
    if (!forecast?.list) return [];
    return aggregateForecastByDay(forecast.list, forecast.city?.timezone ?? 0);
  }, [forecast]);

  return (
    <div className="weather-widget__forecast">
      <p className="weather-widget__title">Прогноз на тиждень</p>

      {loading && <Skeleton active paragraph={{ rows: 2 }} />}
      {error && (
        <div className="weather-widget__error">
          Не вдалось завантажити. <a onClick={onRetry}>Спробувати ще</a>
        </div>
      )}

      {!loading && !error && (
        <div className="weather-widget__forecast-grid">
          {days.map((d) => (
            <div key={d.date} className="weather-widget__forecast-tile">
              <span className="weather-widget__forecast-tile-day">{d.dayShort}</span>
              <WeatherIcon
                size={40}
                iconCode={d.iconCode}
                weatherId={d.weatherId}
                windGust={d.windGust}
                windSpeed={d.windSpeed}
              />
              <span className="weather-widget__forecast-tile-temps">
                {Math.round(d.tempMin)}°C / {Math.round(d.tempMax)}°C
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
