import { Card, Carousel, Select, Tag } from "antd";
import { WeatherTile } from "../components/WeatherTile.js";
import { cities, citiesOptions, cityColors } from "../lib/temp-data.js";
import { useForecastWeather } from "../hooks/useForecastWeather.js";
import { pagesTitles } from "../lib/page-titles.js";
import { useCallback, useRef, useState } from "react";
import TopPanel from "../components/TopPanel.js";
import { useAppSelector } from "../store/hooks.js";
import type { CarouselRef } from "antd/es/carousel";

export const WeatherForecastPage = () => {
  const { loadCityData } = useForecastWeather();
  const forecastWeather = useAppSelector(
    (state) => state.weatherData.forecastWeather as Record<string, unknown[] | undefined>
  );
  const sliderRef = useRef<CarouselRef | null>(null);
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

  const loadAllCitiesData = useCallback(() => {
    cities.forEach((item) => {
      loadCityData({ name: item.name, lat: item.lat, lon: item.lon });
    });
  }, [loadCityData]);

  const filteredCities = cities.filter((city) => selectedCities.includes(city.name));

  return (
    <div className="weather-tab">
      <TopPanel />
      <div className="weather-card-title">
        <h1>{pagesTitles.forecastWeather}</h1>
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
        {filteredCities.map((city) => (
          <Card key={city.name} className="weather-card-forecast">
            <div className="weather-button">
              <h2>{city.name}</h2>
              <span
                className="button-refresh"
                onClick={() => loadCityData({ name: city.name, lat: city.lat, lon: city.lon })}
              >
                &#128260;
              </span>
            </div>
            <div className="forecast-no-scroll">
              <Carousel
                ref={sliderRef}
                arrows
                dots
                dotPosition="bottom"
                effect="scrollx"
                draggable
                infinite
                speed={500}
              >
                {forecastWeather[city.name]?.map((dat, index) => (
                  <Card key={index} className="forecast-card">
                    <WeatherTile data={dat as Parameters<typeof WeatherTile>[0]["data"]} index={index} isForecast={true} />
                  </Card>
                ))}
              </Carousel>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
