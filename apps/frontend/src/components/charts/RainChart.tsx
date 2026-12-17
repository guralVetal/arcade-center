import { useAppSelector } from "../../store/hooks.js";
import dayjs from "dayjs";
import LineChart from "./LineChart.js";

interface RainEntry {
  dt?: number;
  rain?: Record<string, number>;
  snow?: Record<string, number>;
}

interface RainChartProps {
  data?: RainEntry[];
  cityName?: string;
}

export const RainChart = ({ data, cityName }: RainChartProps) => {
  const theme = useAppSelector((state) => state.theme.theme);
  if (!data) return null;

  const labels: string[] = [];
  const rain: number[] = [];
  const snow: number[] = [];
  const rainTime: number[] = [];
  const snowTime: number[] = [];

  data.forEach(({ dt, rain: rainData, snow: snowData }) => {
    labels.push(dayjs.unix(dt ?? 0).format("dddd, HH:mm:ss"));
    rain.push(rainData ? Object.values(rainData)[0] ?? 0 : 0);
    snow.push(snowData ? Object.values(snowData)[0] ?? 0 : 0);
    rainTime.push(rainData ? parseFloat((Object.keys(rainData)[0] ?? "").replace("h", "")) || 0 : 0);
    snowTime.push(snowData ? parseFloat((Object.keys(snowData)[0] ?? "").replace("h", "")) || 0 : 0);
  });

  const getColor = theme === "dark" ? "lightgray" : "rgba(13,4,68,0.5)";

  const datasets = [
    {
      label: "Дощ, мм",
      data: rain,
      borderColor: getColor,
      backgroundColor: getColor,
      pointBackgroundColor: getColor,
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
    },
    {
      label: "Сніг, мм",
      data: snow,
      borderColor: "Indigo",
      backgroundColor: "Indigo",
      pointBackgroundColor: "Indigo",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
    },
    {
      label: "Тривалість дощу, год",
      data: rainTime,
      borderColor: "green",
      backgroundColor: "green",
      pointBackgroundColor: "green",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
    },
    {
      label: "Тривалість снігу, год",
      data: snowTime,
      borderColor: "blue",
      backgroundColor: "blue",
      pointBackgroundColor: "blue",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 1,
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
      <LineChart datasets={datasets} options={options} labels={labels} typeChart="bar" />
    </div>
  );
};
