import { colors } from "../../lib/temp-data.js";
import LineChart from "./LineChart.js";
import { LabelsHelper, type LabelsHelperItem } from "../../lib/labels-helper.js";

interface WeatherEntry extends LabelsHelperItem {
  main?: { pressure?: number };
}

interface AllPressureCitiesProps {
  data?: Record<string, WeatherEntry[]>;
  allCities?: string[];
}

export const AllPressureCities = ({ data, allCities }: AllPressureCitiesProps) => {
  if (!data || !allCities?.length) return null;

  const allData = allCities.map((item) => (data[item] ?? []).map((i) => i?.main?.pressure ?? null));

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
      title: { display: true, text: "Тиск" },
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
