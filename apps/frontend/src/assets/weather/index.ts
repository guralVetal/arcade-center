import clearDay from "./clear-day.svg";
import clearNight from "./clear-night.svg";
import partlyCloudyDay from "./partly-cloudy-day.svg";
import partlyCloudyNight from "./partly-cloudy-night.svg";
import cloudy from "./cloudy.svg";
import overcastDay from "./overcast-day.svg";
import overcastNight from "./overcast-night.svg";
import drizzle from "./drizzle.svg";
import rain from "./rain.svg";
import extremeRain from "./extreme-rain.svg";
import snowflake from "./snowflake.svg";
import snow from "./snow.svg";
import extremeSnow from "./extreme-snow.svg";
import sleet from "./sleet.svg";
import hail from "./hail.svg";
import thunderstorms from "./thunderstorms.svg";
import thunderstormsRain from "./thunderstorms-rain.svg";
import fog from "./fog.svg";
import mist from "./mist.svg";
import haze from "./haze.svg";
import wind from "./wind.svg";
import tornado from "./tornado.svg";

export type WeatherIconName =
  | "clear-day"
  | "clear-night"
  | "partly-cloudy-day"
  | "partly-cloudy-night"
  | "cloudy"
  | "overcast-day"
  | "overcast-night"
  | "drizzle"
  | "rain"
  | "extreme-rain"
  | "snowflake"
  | "snow"
  | "extreme-snow"
  | "sleet"
  | "hail"
  | "thunderstorms"
  | "thunderstorms-rain"
  | "fog"
  | "mist"
  | "haze"
  | "wind"
  | "tornado";

export const WEATHER_ICON_URL: Record<WeatherIconName, string> = {
  "clear-day": clearDay,
  "clear-night": clearNight,
  "partly-cloudy-day": partlyCloudyDay,
  "partly-cloudy-night": partlyCloudyNight,
  cloudy,
  "overcast-day": overcastDay,
  "overcast-night": overcastNight,
  drizzle,
  rain,
  "extreme-rain": extremeRain,
  snowflake,
  snow,
  "extreme-snow": extremeSnow,
  sleet,
  hail,
  thunderstorms,
  "thunderstorms-rain": thunderstormsRain,
  fog,
  mist,
  haze,
  wind,
  tornado,
};
