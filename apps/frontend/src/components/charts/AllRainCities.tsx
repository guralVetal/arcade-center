import LineChart from "./LineChart.js";
import { colors } from "../../lib/temp-data.js";
import { LabelsHelper, type LabelsHelperItem } from "../../lib/labels-helper.js";

interface RainEntry extends LabelsHelperItem {
  rain?: Record<string, number>;
  snow?: Record<string, number>;
}

interface AllRainCitiesProps {
  data?: Record<string, RainEntry[]>;
  allCities?: string[];
}

export const AllRainCities = ({ data, allCities }: AllRainCitiesProps) => {
  if (!data || !allCities?.length) return null;

  const getRainValues = (cityData: RainEntry[] | undefined) =>
    (cityData ?? []).map((item) => (item?.rain ? Object.values(item.rain)[0] ?? 0 : 0));

  const getSnowValues = (cityData: RainEntry[] | undefined) =>
    (cityData ?? []).map((item) => (item?.snow ? Object.values(item.snow)[0] ?? 0 : 0));

  const labels = LabelsHelper({ data: data[allCities[0] ?? ""] ?? [] }) ?? [];

  const datasets = allCities.map((city, index) => ({
    label: `${city} Дощ`,
    data: getRainValues(data[city]),
    borderColor: colors[index % colors.length],
    backgroundColor: colors[index % colors.length],
    borderWidth: 2,
    tension: 0.4,
    pointRadius: 1,
    pointBackgroundColor: colors[index % colors.length],
  }));

  const datasetsSnow = allCities.map((city, index) => ({
    label: `${city} Сніг`,
    data: getSnowValues(data[city]),
    borderColor: colors[(index + 6) % colors.length],
    backgroundColor: colors[(index + 6) % colors.length],
    borderWidth: 2,
    tension: 0.4,
    pointRadius: 1,
    pointBackgroundColor: colors[(index + 6) % colors.length],
  }));

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "top" as const },
      title: { display: true, text: "Опади" },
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
      <LineChart datasets={datasetsSnow.concat(datasets)} options={options} labels={labels} typeChart="bar" />
    </div>
  );
};
