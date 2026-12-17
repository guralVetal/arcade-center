import LineChart from "./LineChart.js";
import dayjs from "dayjs";
import { useAppSelector } from "../../store/hooks.js";

interface TempEntry {
  dt?: number;
  main: { temp: number; feels_like: number };
}

interface TemperatureChartProps {
  data?: TempEntry[];
  cityName?: string;
}

export const TemperatureChart = ({ data, cityName }: TemperatureChartProps) => {
  const theme = useAppSelector((state) => state.theme.theme);
  if (!data) return null;
  const temp: number[] = [];
  const labels: string[] = [];
  const feels_like: number[] = [];

  data.forEach((item) => {
    labels.push(dayjs.unix(item?.dt ?? 0).format("dddd, HH:MM:ss"));
    temp.push(item.main.temp);
    feels_like.push(item.main.feels_like);
  });

  const datasets = [
    {
      label: `Температура °С`,
      data: temp,
      borderColor: theme === "dark" ? "grey" : "black",
      backgroundColor: "rgba(75, 192, 192, 0.2)",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
      pointBackgroundColor: "rgba(75, 192, 192, 1)",
    },
    {
      label: "Як відчувається °С",
      data: feels_like,
      borderColor: "red",
      backgroundColor: "rgba(75, 192, 192, 0.2)",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
      pointBackgroundColor: "rgba(75, 192, 192, 1)",
    },
  ];

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "top" as const },
      title: { display: true, text: cityName },
      zoom: {
          pan: {
            enabled: true,
            mode: "x", // можна "xy"
          },
          zoom: {
            wheel: {
              enabled: true,
            },
            pinch: {
              enabled: true,
            },
            mode: "x", // zoom тільки по осі X
          },
        },
    },
  };

  return (
    <div className="graph">
      <LineChart datasets={datasets} options={options} labels={labels} typeChart="line" />
    </div>
  );
};
