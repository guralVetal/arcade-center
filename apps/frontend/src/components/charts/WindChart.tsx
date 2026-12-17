import { useAppSelector } from "../../store/hooks.js";
import dayjs from "dayjs";
import LineChart from "./LineChart.js";

interface WindEntry {
  dt?: number;
  wind: { speed: number; gust?: number };
}

interface WindChartProps {
  data?: WindEntry[];
  cityName?: string;
}

export const WindChart = ({ data, cityName }: WindChartProps) => {
  const theme = useAppSelector((state) => state.theme.theme);
  if (!data) return null;
  const wind: number[] = [];
  const labels: string[] = [];
  const gust: number[] = [];

  data.forEach((item) => {
    labels.push(dayjs.unix(item?.dt ?? 0).format("dddd, HH:MM:ss"));
    wind.push(item.wind.speed);
    gust.push(item.wind.gust ?? 0);
  });

  const datasets = [
    {
      label: `Швидкість вітру`,
      data: wind,
      borderColor: theme === "dark" ? "grey" : "black",
      backgroundColor: "rgba(75, 192, 192, 0.2)",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
      pointBackgroundColor: "rgba(75, 192, 192, 1)",
    },
    {
      label: "Пориви вітру",
      data: gust,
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
    scales: {
      y: { beginAtZero: true },
    },
  };

  return (
    <div className="graph">
      <LineChart datasets={datasets} options={options} labels={labels} typeChart="line" />
    </div>
  );
};
