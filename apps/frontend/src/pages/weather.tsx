import { api } from "../api/endpoints.js";
import { cities, cityColors, citiesOptions } from "../lib/temp-data.js";
import { Card, Select, Spin, Tag } from "antd";
import { WeatherTile } from "../components/WeatherTile.js";
import { pagesTitles } from "../lib/page-titles.js";
import { addCurrentWeather } from "../store/slices/weatherData.js";
import { useCallback, useEffect, useState } from "react";
import TopPanel from "../components/TopPanel.js";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";

interface CurrentCityWeather {
  dt?: number;
  weather?: { icon?: string; main?: string }[];
  main?: Record<string, number>;
  wind?: Record<string, number>;
  clouds?: { all?: number };
  visibility?: number;
  sys?: { sunrise?: number; sunset?: number };
}

export const WeatherPage = () => {
  const dispatch = useAppDispatch();
  const currentWeather = useAppSelector(
    (state) => state.weatherData.currentWeather as Record<string, CurrentCityWeather | undefined>
  );

  const [selectedCities, setSelectedCities] = useState<string[]>(["Львів", "Соснівка", "Дуброва"]);

  const tagRender = (props: {
    label: React.ReactNode;
    value: string;
    closable: boolean;
    onClose: (e: React.MouseEvent<HTMLElement, MouseEvent>) => void;
  }) => {
    const { label, value, closable, onClose } = props;
    const onPreventMouseDown = (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    return (
      <Tag
        color={cityColors[value] || "default"}
        onMouseDown={onPreventMouseDown}
        closable={closable}
        onClose={onClose}
        style={{ marginInlineEnd: 4 }}
      >
        {label}
      </Tag>
    );
  };

  const loadCityData = useCallback(
    ({ name, lat, lon }: { name: string; lat: number; lon: number }) => {
      api.weather
        .current(lat, lon)
        .then((data) => {
          dispatch(addCurrentWeather({ name, data }));
        })
        .catch((err) => {
          console.log(err);
        });
    },
    [dispatch]
  );

  const loadAllCitiesData = () => {
    cities.forEach((item) => {
      loadCityData({ name: item.name, lat: item.lat, lon: item.lon });
    });
  };

  useEffect(() => {
    cities.forEach((city) => {
      loadCityData({ name: city.name, lat: city.lat, lon: city.lon });
    });
  }, [loadCityData]);

  const filteredCities = cities.filter((city) => selectedCities.includes(city.name));

  return (
    <div className="weather-tab">
      <TopPanel />
      <div className="weather-card-title">
        <h1>{pagesTitles.currentWeather}</h1>
        <span className="button-refresh" onClick={loadAllCitiesData}>
          &#128260;
        </span>
      </div>
      <div className="weather-card-new">
        <Select
          mode="multiple"
          tagRender={tagRender}
          value={selectedCities}
          onChange={setSelectedCities}
          style={{ width: "100%" }}
          options={citiesOptions}
          className="select-cities"
        />
        {!filteredCities && (
          <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} />
        )}
        {filteredCities.map((city, index) => {
          return (
            <Card key={index} className="card-new">
              <div className="weather-button">
                <h2>{city.name}</h2>
                <span
                  className="button-refresh"
                  onClick={() => loadCityData({ name: city.name, lat: city.lat, lon: city.lon })}
                >
                  &#128260;
                </span>
              </div>
              {currentWeather[city.name] && (
                <div className="weather-scroll">
                  <WeatherTile data={currentWeather[city.name]} index={index} />
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};
