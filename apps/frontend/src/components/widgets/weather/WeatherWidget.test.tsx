import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import themeReducer from "../../../store/slices/theme.js";
import weatherDataReducer from "../../../store/slices/weatherData.js";
import { WeatherWidget } from "./WeatherWidget.js";

vi.mock("../../../hooks/useWidgetWeather.js", () => ({
  useWidgetWeather: () => ({
    current: undefined,
    forecast: undefined,
    airPollution: undefined,
    loading: { current: true, forecast: true, airPollution: true },
    errors: {},
    refresh: () => {},
  }),
}));

vi.mock("./RadarMapCard.js", () => ({
  RadarMapCard: () => <div data-testid="radar-mock" />,
}));

const store = configureStore({
  reducer: { theme: themeReducer, weatherData: weatherDataReducer },
});

describe("WeatherWidget", () => {
  it("renders all four sections without throwing", () => {
    const { container, getByTestId } = render(
      <Provider store={store}>
        <WeatherWidget cityName="Львів" />
      </Provider>,
    );
    expect(container.querySelector(".weather-widget--dark")).toBeTruthy();
    expect(container.querySelector(".weather-widget__current")).toBeTruthy();
    expect(container.querySelector(".weather-widget__forecast")).toBeTruthy();
    expect(getByTestId("radar-mock")).toBeTruthy();
    expect(container.querySelector(".weather-widget__aqi")).toBeTruthy();
  });
});
