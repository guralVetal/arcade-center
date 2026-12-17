import LineChart from "./LineChart.js";
import { currencies, metals, colors } from "../../lib/temp-data.js";
import type { ChartOptions } from "chart.js";

interface ExchangePoint {
  exchangedate?: string;
  rate_per_unit?: number;
}

interface ExchangeChartProps {
  data?: Record<string, ExchangePoint[]>;
  type: "currencies" | "metals" | string;
}

export const ExchangeChart = ({ data, type }: ExchangeChartProps) => {
  if (!data) return null;

  const selectedSet = type === "currencies" ? currencies : metals;
  const firstCurrencyCode = selectedSet[0]?.valCode ?? "";
  const calcDates = (data[firstCurrencyCode] ?? []).map((item) => item?.exchangedate ?? "");

  const datasets = selectedSet.map((item, index) => ({
    label: item.name,
    data: (data[item.valCode] ?? []).map((i) => i?.rate_per_unit ?? null),
    borderColor: colors[index % colors.length],
    backgroundColor: colors[index % colors.length],
    borderWidth: 2,
    tension: 0.4,
    pointRadius: 1,
    pointBackgroundColor: colors[index % colors.length],
  }));

  // TODO(types): chart.js tooltip callbacks carry rich generics; cast preserves runtime behavior.
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "top" as const },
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
      tooltip: {
        callbacks: {
          label: (context: { raw?: unknown; dataset: { label?: string } }): string => {
            const value = (context.raw as number | string | null | undefined) ?? "–";
            return `${context.dataset.label}: ${value} ₴`;
          },
          title: (tooltipItems: { label?: string }[]): string =>
            `Дата: ${tooltipItems[0]?.label ?? ""}`,
        },
      },
    },
  } as unknown as ChartOptions<"line">;

  return (
    <div className="graph">
      <LineChart datasets={datasets} options={options} labels={calcDates} typeChart="line" />
    </div>
  );
};
