import { useEffect, useState } from "react";
import { Select } from "antd";
import TopPanel from "../../components/TopPanel.js";
import { citiesOptions } from "../../lib/temp-data.js";
import { pagesTitles } from "../../lib/page-titles.js";
import { WeatherWidget } from "../../components/widgets/weather/WeatherWidget.js";

const STORAGE_KEY = "widget-weather:selected-city";
const DEFAULT_CITY = "Львів";

const readStoredCity = (): string => {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_CITY;
  } catch {
    return DEFAULT_CITY;
  }
};

export const WidgetWeatherPage = () => {
  const [city, setCity] = useState<string>(readStoredCity);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, city); } catch { /* ignore quota errors */ }
  }, [city]);

  return (
    <div className="weather-tab">
      <TopPanel />
      <div className="weather-card-title">
        <h1>{pagesTitles.widgetWeather}</h1>
      </div>
      <div style={{ padding: "0 16px 16px" }}>
        <Select
          value={city}
          onChange={setCity}
          options={citiesOptions}
          style={{ width: 220, marginBottom: 16 }}
        />
        <WeatherWidget cityName={city} />
      </div>
    </div>
  );
};
