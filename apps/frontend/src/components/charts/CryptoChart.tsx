import LineChart from "./LineChart.js";
import dayjs from "dayjs";
import { colors } from "../../lib/temp-data.js";

interface CryptoTick {
  close?: number;
  updatedAt?: string;
}

interface CryptoChartProps {
  data?: { tickersHistory?: { bid?: CryptoTick[] } };
  name: string;
  index: number;
}

export const CryptoChart = ({ data, name, index }: CryptoChartProps) => {
  if (!data) return null;

  const history = data?.tickersHistory?.bid ?? [];

  const { values, labels } = history.reduceRight<{ values: (number | null)[]; labels: string[] }>(
    (acc, item) => {
      acc.values.push(item.close ?? null);
      acc.labels.push(dayjs(item.updatedAt).format("YYYY-MM-DD HH:mm"));
      return acc;
    },
    { values: [], labels: [] }
  );

  const datasets = [
    {
      label: name,
      data: values,
      borderColor: colors[index % colors.length],
      backgroundColor: colors[index % colors.length],
      borderWidth: 2,
      tension: 0.6,
      pointRadius: 3,
      pointBackgroundColor: colors[index % colors.length],
    },
  ];

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "top" as const,
        labels: { font: { size: 18 } },
      },
      title: { display: true },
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
