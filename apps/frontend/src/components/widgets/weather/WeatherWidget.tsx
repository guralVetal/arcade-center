import { Button } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { cities } from "../../../lib/temp-data.js";
import { useAppSelector } from "../../../store/hooks.js";
import { useWidgetWeather } from "../../../hooks/useWidgetWeather.js";
import { CurrentConditionsCard } from "./CurrentConditionsCard.js";
import { WeeklyForecastCard } from "./WeeklyForecastCard.js";
import { RadarMapCard } from "./RadarMapCard.js";
import { AirQualityCard } from "./AirQualityCard.js";
import "../../../styles/weather-widget.css";
import type { AirPollution } from "@pkg/shared";

interface Props { cityName: string; }

export const WeatherWidget = ({ cityName }: Props) => {
  const theme = useAppSelector((s) => s.theme.theme);
  const { current, forecast, airPollution, loading, errors, refresh } = useWidgetWeather(cityName);
  const city = cities.find((c) => c.name === cityName);

  const rootClass = `weather-widget weather-widget--${theme}`;

  return (
    <div className={rootClass}>
      <div style={{ position: "absolute", top: 8, right: 8, zIndex: 1 }}>
        <Button size="small" icon={<ReloadOutlined />} onClick={refresh} />
      </div>

      <CurrentConditionsCard
        cityName={cityName}
        data={current as Parameters<typeof CurrentConditionsCard>[0]["data"]}
        loading={loading.current}
        error={errors.current}
        onRetry={refresh}
      />

      <WeeklyForecastCard
        forecast={forecast as Parameters<typeof WeeklyForecastCard>[0]["forecast"]}
        loading={loading.forecast}
        error={errors.forecast}
        onRetry={refresh}
      />

      <div className="weather-widget__radar">
        {city && <RadarMapCard lat={city.lat} lon={city.lon} />}
        <AirQualityCard
          data={airPollution as AirPollution | undefined}
          loading={loading.airPollution}
          error={errors.airPollution}
          onRetry={refresh}
        />
      </div>
    </div>
  );
};
