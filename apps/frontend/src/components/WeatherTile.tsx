import dayjs from "dayjs";
import { WeatherIcon } from "./widgets/weather/WeatherIcon.js";

// TODO(types): Tighten when the OpenWeather payload schema lands in @pkg/shared.
interface WeatherTileEntry {
  dt?: number;
  dt_txt?: string;
  weather?: { id?: number; icon?: string; main?: string }[];
  main?: {
    temp?: number;
    humidity?: number;
    pressure?: number;
    grnd_level?: number;
    sea_level?: number;
    feels_like?: number;
    temp_max?: number;
    temp_min?: number;
  };
  clouds?: { all?: number };
  wind?: { speed?: number; gust?: number; deg?: number };
  visibility?: number;
  sys?: { sunrise?: number; sunset?: number };
}

interface WeatherTileProps {
  data?: WeatherTileEntry;
  index: number;
  isForecast?: boolean;
}

export const WeatherTile = ({ data, index, isForecast = false }: WeatherTileProps) => {
  const w = data?.weather?.[0];
  return (
    <div id={`${data?.dt ?? 0}${index}`}>
      <div>
        <div>
          <span>{`${dayjs.unix(data?.dt ?? 0).format("dddd, HH:MM:ss")}`}</span>
          <WeatherIcon
            size={50}
            iconCode={w?.icon}
            weatherId={w?.id}
            windGust={data?.wind?.gust}
            windSpeed={data?.wind?.speed}
          />
          <span>{`${Math.round((data?.main?.temp ?? 0) * 10) / 10}°С`}</span>
        </div>
      </div>
      <div>
        {`Хмарність: `}
        <span>{`${data?.clouds?.all ?? 0}% (${data?.weather?.[0]?.main ?? ""})`}</span>
      </div>
      <div>
        {`Вологість: `}
        <span>{`${data?.main?.humidity ?? 0}%`}</span>
      </div>
      <div>
        {`Атмосферний тиск: `}
        <span>{`${data?.main?.pressure ?? 0} гПа`}</span>
      </div>
      <div>
        {`Атмосферний тиск на рівні землі: `}
        <span>{`${data?.main?.grnd_level ?? 0} гПа`}</span>
      </div>
      <div>
        {`Атмосферний тиск на рівні моря: `}
        <span>{`${data?.main?.sea_level ?? 0} гПа`}</span>
      </div>
      <div>
        {"Температура (відчувається): "}
        <span>{`${Math.round((data?.main?.feels_like ?? 0) * 10) / 10} °С`}</span>
      </div>
      <div>
        {`Температура (макс): `}
        <span>{`${Math.round((data?.main?.temp_max ?? 0) * 10) / 10} °С`}</span>
      </div>
      <div>
        {`Температура (мін): `}
        <span>{`${Math.round((data?.main?.temp_min ?? 0) * 10) / 10} °С`}</span>
      </div>
      <div>
        {`Швидкість вітру: `}
        <span>{`${data?.wind?.speed ?? 0} м/c`}</span>
      </div>
      <div>
        {`Пориви вітру: `}
        <span>{`${data?.wind?.gust ?? 0} м/c`}</span>
      </div>
      <div>
        {`Напрямок вітру: `}
        <span>{`${data?.wind?.deg ?? 0}°`}</span>
      </div>
      <div>
        {`Видимість: `}
        <span>{`${data?.visibility ?? 0} м`}</span>
      </div>
      {isForecast && (
        <div>
          {`Дата: `}
          <span>{`${data?.dt_txt ?? ""}`}</span>
        </div>
      )}
      {!isForecast && (
        <>
          <div>
            {`Схід сонця `}
            <span>{`${dayjs.unix(data?.sys?.sunrise ?? 0).format("dddd, HH:MM:ss")}`}</span>
          </div>
          <div>
            {`Захід сонця `}
            <span>{`${dayjs.unix(data?.sys?.sunset ?? 0).format("dddd, HH:MM:ss")}`}</span>
          </div>
        </>
      )}
    </div>
  );
};
