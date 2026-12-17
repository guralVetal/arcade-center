import { Skeleton } from "antd";
import dayjs from "dayjs";
import { WeatherIcon } from "./WeatherIcon.js";

interface CurrentData {
  dt?: number;
  weather?: { id?: number; icon?: string; main?: string; description?: string }[];
  main?: { temp?: number; feels_like?: number; humidity?: number };
  wind?: { speed?: number; gust?: number; deg?: number };
  name?: string;
}

interface Props {
  cityName: string;
  data?: CurrentData;
  loading?: boolean;
  error?: Error;
  onRetry: () => void;
}

const compass = (deg: number): string => {
  const dirs = ["Пн", "Пн-Сх", "Сх", "Пд-Сх", "Пд", "Пд-Зх", "Зх", "Пн-Зх"];
  return dirs[Math.round(((deg % 360) / 45)) % 8] ?? "Пн";
};

export const CurrentConditionsCard = ({ cityName, data, loading, error, onRetry }: Props) => {
  return (
    <div className="weather-widget__current">
      <p className="weather-widget__title">Погода на сьогодні</p>
      <div>🇺🇦 {cityName}, UA</div>

      {loading && <Skeleton active paragraph={{ rows: 3 }} />}

      {error && (
        <div className="weather-widget__error">
          Не вдалось завантажити. <a onClick={onRetry}>Спробувати ще</a>
        </div>
      )}

      {!loading && !error && data && (
        <>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Оновлено: {data.dt ? dayjs.unix(data.dt).format("HH:mm") : "—"}
          </div>
          <div className="weather-widget__current-main">
            {data.weather?.[0]?.icon && (
              <WeatherIcon
                className="weather-widget__current-icon"
                size={80}
                iconCode={data.weather[0].icon}
                weatherId={data.weather[0].id}
                windGust={data.wind?.gust}
                windSpeed={data.wind?.speed}
                alt={data.weather[0].description ?? ""}
              />
            )}
            <div className="weather-widget__current-temp">
              {Math.round(data.main?.temp ?? 0)}°C
            </div>
          </div>
          <div>{data.weather?.[0]?.description ?? ""}</div>
          <div className="weather-widget__current-row">
            <span>Відчувається як</span>
            <span>{Math.round(data.main?.feels_like ?? 0)}°C</span>
          </div>
          <div className="weather-widget__current-row">
            <span>Вологість</span>
            <span>{data.main?.humidity ?? 0}%</span>
          </div>
          <div className="weather-widget__current-row">
            <span>Вітер</span>
            <span>
              {Math.round((data.wind?.speed ?? 0) * 3.6)} км/год
              {data.wind?.deg !== undefined ? ` (${compass(data.wind.deg)})` : ""}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
