import { LabelsHelper, type LabelsHelperItem } from "../../lib/labels-helper.js";
import { colors } from "../../lib/temp-data.js";
import LineChart from "./LineChart.js";

interface TempEntry extends LabelsHelperItem {
  main?: { temp?: number };
}

interface AllTempCitiesProps {
  data?: Record<string, TempEntry[]>;
  allCities?: string[];
}

export const AllTempCities = ({ data, allCities }: AllTempCitiesProps) => {
  if (!data || !allCities?.length) return null;

  const allData = allCities.map((item) => (data[item] ?? []).map((i) => i?.main?.temp ?? null));

  const labels = LabelsHelper({ data: data[allCities[0] ?? ""] ?? [] }) ?? [];

  const datasets = allCities.map((it, index) => ({
    label: `${it}`,
    data: allData[index] ?? [],
    borderColor: colors[index % colors.length],
    backgroundColor: colors[index % colors.length],
    borderWidth: 2,
    tension: 0.4,
    pointRadius: 1,
    pointBackgroundColor: colors[index % colors.length],
  }));

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "top" as const },
      title: { display: true, text: "Температура" },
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
