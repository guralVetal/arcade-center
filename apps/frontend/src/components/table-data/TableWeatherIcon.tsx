import { TableForm } from "../Table.js";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { WeatherIcon } from "../widgets/weather/WeatherIcon.js";

interface WeatherEntry {
  dt?: number;
  weather: { id: number; icon: string; main: string; description: string }[];
  main: { temp: number; feels_like: number };
  wind: { speed: number; gust?: number; deg: number };
  rain?: Record<string, number>;
}

interface TableRow {
  key: number;
  id: string | number;
  icon: ReactNode;
  main: string;
  temp: number;
  feels_like: number;
  description: string;
  wind: number;
  rain: number;
  rain_time: string | number;
  gust: number | undefined;
  deg: string;
  date: string;
}

interface TableWeatherIconProps {
  data?: WeatherEntry[];
}

export const TableWeatherIcon = ({ data }: TableWeatherIconProps) => {
  const tableData: TableRow[] | undefined = data?.map((item, index) => {
    const windDirections = (value: number): string => {
      switch (true) {
        case value === 0:
          return "⬇️";
        case value > 0 && value < 90:
          return "↙️";
        case value === 90:
          return "⬅️";
        case value > 90 && value < 180:
          return "↖️";
        case value === 180:
          return "⬆️";
        case value > 180 && value < 270:
          return "↗️";
        case value === 270:
          return "➡️";
        case value > 270 && value < 360:
          return "↘️";
        default:
          return "❓";
      }
    };

    const first = item.weather[0];
    return {
      key: index,
      id: (first?.id ?? 0) + index,
      icon: (
        <WeatherIcon
          size={40}
          iconCode={first?.icon}
          weatherId={first?.id}
          windGust={item.wind.gust}
          windSpeed={item.wind.speed}
        />
      ),
      main: first?.main ?? "",
      temp: item.main.temp,
      feels_like: item.main.feels_like,
      description: first?.description ?? "",
      wind: item.wind.speed,
      rain: item.rain ? Object.values(item.rain)[0] ?? 0 : 0,
      rain_time: item.rain ? Object.keys(item.rain)[0] ?? 0 : 0,
      gust: item.wind.gust,
      deg: windDirections(item.wind.deg),
      date: dayjs.unix(item?.dt ?? 0).format("DD.MM.YY, HH:MM"),
    };
  });

  const columns = [
    { title: "Дата", dataIndex: "date" },
    { title: <span>Темп, <br /> °С</span>, dataIndex: "temp" },
    { title: <span>Відч, <br /> °С</span>, dataIndex: "feels_like" },
    { title: <span>Вітер,<br />м/с</span>, dataIndex: "wind" },
    { title: <span>Порив,<br />м/с</span>, dataIndex: "gust" },
    { title: "Напрям", dataIndex: "deg" },
    { title: "", dataIndex: "icon" },
    { title: <span>Дощ,<br />мм</span>, dataIndex: "rain" },
    { title: "Тривал, год", dataIndex: "rain_time" },
    { title: "Основне", dataIndex: "main" },
    { title: "Деталі", dataIndex: "description" },
  ];

  return (
    <>
      <TableForm<TableRow> data={tableData ?? []} columns={columns} scroll={{ y: 400 }} />
    </>
  );
};
