import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

type NamedRecord = Record<string, unknown>;

export interface WeatherDataState {
  currentWeather: NamedRecord;
  // Array of forecast points (data.list). Consumed by Dashboard and weather-forecast pages.
  forecastWeather: NamedRecord;
  // Whole OpenWeather forecast response ({ list, city, ... }). Consumed by the weather widget.
  forecastWeatherFull: NamedRecord;
  airPollution: NamedRecord;
}

const initialState: WeatherDataState = {
  currentWeather: {},
  forecastWeather: {},
  forecastWeatherFull: {},
  airPollution: {},
};

interface NamedDataPayload {
  name: string;
  data: unknown;
}

const weatherDataSlice = createSlice({
  name: "weatherData",
  initialState,
  reducers: {
    addCurrentWeather(state, action: PayloadAction<NamedDataPayload>) {
      state.currentWeather = { ...state.currentWeather, [action.payload.name]: action.payload.data };
    },
    addForecastWeather(state, action: PayloadAction<NamedDataPayload>) {
      state.forecastWeather = { ...state.forecastWeather, [action.payload.name]: action.payload.data };
    },
    addForecastWeatherFull(state, action: PayloadAction<NamedDataPayload>) {
      state.forecastWeatherFull = { ...state.forecastWeatherFull, [action.payload.name]: action.payload.data };
    },
    addAirPollution(state, action: PayloadAction<NamedDataPayload>) {
      state.airPollution = { ...state.airPollution, [action.payload.name]: action.payload.data };
    },
  },
});

export const {
  addCurrentWeather,
  addForecastWeather,
  addForecastWeatherFull,
  addAirPollution,
} = weatherDataSlice.actions;

export default weatherDataSlice.reducer;
