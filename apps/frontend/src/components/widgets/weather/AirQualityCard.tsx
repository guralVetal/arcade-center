import { Skeleton } from "antd";
import type { AirPollution } from "@pkg/shared";

interface Props {
  data?: AirPollution;
  loading?: boolean;
  error?: Error;
  onRetry: () => void;
}

const AQI_LABEL: Record<1 | 2 | 3 | 4 | 5, { text: string; color: string }> = {
  1: { text: "Добре",        color: "#16a34a" },
  2: { text: "Задовільно",   color: "#65a30d" },
  3: { text: "Помірно",      color: "#ca8a04" },
  4: { text: "Погано",       color: "#dc2626" },
  5: { text: "Дуже погано",  color: "#7c2d12" },
};

export const AirQualityCard = ({ data, loading, error, onRetry }: Props) => {
  return (
    <div className="weather-widget__aqi">
      <p className="weather-widget__title">Якість повітря</p>

      {loading && <Skeleton active paragraph={{ rows: 2 }} />}
      {error && (
        <div className="weather-widget__error">
          Не вдалось завантажити. <a onClick={onRetry}>Спробувати ще</a>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {(() => {
            const entry = data.list[0]!;
            if (!entry) return null;
            const meta = AQI_LABEL[entry.main.aqi];
            return (
              <>
                <div className="weather-widget__aqi-badge">
                  <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 999, background: meta.color }} />
                  AQI: {entry.main.aqi} — {meta.text}
                </div>
                <div className="weather-widget__aqi-pm">
                  <span>PM2.5</span><span>{entry.components.pm2_5.toFixed(1)}</span>
                </div>
                <div className="weather-widget__aqi-pm">
                  <span>PM10</span><span>{entry.components.pm10.toFixed(1)}</span>
                </div>
              </>
            );
          })()}
        </>
      )}
    </div>
  );
};
