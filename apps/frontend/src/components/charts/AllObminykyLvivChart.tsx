import { useMemo } from "react";
import dayjs from "dayjs";
import { colors } from "../../lib/temp-data.js";
import LineChart from "./LineChart.js";

interface ObminykyRow {
  address?: string;
  name?: string;
  created_at?: string;
  buy_rate?: number;
  sell_rate?: number;
  [key: string]: unknown;
}

interface AllObminykyLvivChartProps {
  data?: ObminykyRow[];
  type: "buy_rate" | "sell_rate" | string;
  className?: string;
}

export const AllObminykyLvivChart = ({
  data = [],
  type,
  className,
}: AllObminykyLvivChartProps) => {
  const prepared = useMemo(() => {
    // 1. нормалізовані дати
    const dates = Array.from(
      new Set(
        data.map((item) =>
          dayjs(item.created_at).add(3, "hour").format("YYYY-MM-DD HH:mm:ss")
        )
      )
    ).sort();

    // 2. всі address
    const addresses = Array.from(
      new Set(data.map((item) => item.address).filter(Boolean) as string[])
    );

    // 3. назви
    const nameMap = data.reduce<Record<string, string>>((acc, item) => {
      if (item.address && item.name) {
        acc[item.address] = item.name;
      }
      return acc;
    }, {});

    // 4. pivot: address -> (date -> value)
    const pivot: Record<string, Record<string, number | null>> = {};

    for (const item of data) {
      if (!item.address || !item.created_at) continue;

      const address = item.address;

      const date = dayjs(item.created_at)
        .add(3, "hour")
        .format("YYYY-MM-DD HH:mm:ss");

      pivot[address] ??= {};

      pivot[address][date] =
        (item as Record<string, number | undefined>)[type] ?? null;
    }

    // 5. datasets з вирівнюванням по датах
    const datasets = addresses.map((address, index) => {
      const byDate = pivot[address] || {};

      return {
        label: nameMap[address] ?? address,
        data: dates.map((d) => byDate[d] ?? null),
        borderColor: colors[index % colors.length],
        backgroundColor: colors[index % colors.length],
        borderWidth: 2,
        tension: 0.6,
        pointRadius: 3,
      };
    });

    return { datasets, dates };
  }, [data, type]);

  const options = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top" as const },
        title: { display: false },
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
      },
    }),
    []
  );

  return (
    <div className={`graph ${className || ""}`}>
      <LineChart
        datasets={prepared.datasets}
        options={options}
        labels={prepared.dates}
        typeChart="line"
      />
    </div>
  );
};