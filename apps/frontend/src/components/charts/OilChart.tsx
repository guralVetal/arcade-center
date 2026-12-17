import dayjs from "dayjs";
import { colors } from "../../lib/temp-data.js";
import LineChart from "./LineChart.js";
import type { ChartOptions } from "chart.js";

interface OilRow {
  date?: string;
  price?: number;
}

interface OilChartProps {
  data?: Record<string, OilRow[]>;
  marks: string[];
}

export const OilChart = ({ data, marks }: OilChartProps) => {
  if (!data) return null;

  const values = (dataArray: OilRow[] | undefined, uniqueDates: string[]) => {
    const dateToPriceMap = new Map<string, number | undefined>(
      (dataArray ?? []).map((item) => [
        dayjs(item.date).format("YYYY-MM-DD HH:mm"),
        item.price,
      ])
    );
    return uniqueDates.map((date) => dateToPriceMap.get(date) ?? null);
  };

  const allDates = marks.flatMap((mark) =>
    (data[mark] ?? []).map((g) => dayjs(g.date).format("YYYY-MM-DD HH:mm"))
  );
  const uniqueDates = Array.from(new Set(allDates)).sort();

  const datasets = marks.map((mark, index) => ({
    label: mark,
    data: values(data[mark], uniqueDates),
    borderColor: colors[index % colors.length],
    backgroundColor: colors[index % colors.length],
    borderWidth: 2,
    tension: 0.6,
    pointRadius: 3,
    pointBackgroundColor: colors[index % colors.length],
  }));

  // TODO(types): chart.js annotation plugin types are intricate; preserving the source config via cast.
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "top" as const,
        labels: { font: { size: 18 } },
      },
      title: { display: true },
      // 🔥 ZOOM / PAN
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
      annotation: {
        annotations: {
          line60: {
            type: "line" as const,
            yMin: 50,
            yMax: 50,
            borderColor: "red",
            borderWidth: 2,
            borderDash: [6, 6],
            label: {
              enabled: true,
              display: true,
              content: "Рентабільність москальської нафти",
              position: "center" as const,
              backgroundColor: "rgba(255,0,0,0.2)",
              color: "red",
              font: { style: "bold" as const },
            },
          },
        },
      },
    },
  } as unknown as ChartOptions<"line">;

  return (
    <div className="graph">
      <LineChart datasets={datasets} options={options} labels={uniqueDates} typeChart="line" />
    </div>
  );
};
