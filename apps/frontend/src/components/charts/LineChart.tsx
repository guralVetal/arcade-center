import { useEffect, useRef } from "react";
import zoomPlugin from "chartjs-plugin-zoom";
import Chart, { type ChartConfiguration, type ChartType } from "chart.js/auto";
import annotationPlugin from "chartjs-plugin-annotation";
import { Chart as ChartJS } from "chart.js";

ChartJS.register(annotationPlugin);
ChartJS.register(zoomPlugin);

export interface LineChartProps {
  // Datasets and options are passed through to chart.js, so we keep them loose.
  // TODO(types): consider sharing dataset typings via a chart helper.
  datasets: unknown[];
  options?: unknown;
  labels: (string | number | null | undefined)[];
  typeChart: ChartType;
}

const LineChart = ({ datasets, options, labels, typeChart }: LineChartProps) => {
  const chartRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstance = useRef<Chart | null>(null);

  useEffect(() => {
    if (chartInstance.current) {
      chartInstance.current.destroy();
    }

    const ctx = chartRef.current?.getContext("2d");
    if (!ctx) return;

    const config = {
      type: typeChart,
      data: {
        labels,
        datasets,
      },
      options,
    } as unknown as ChartConfiguration;

    chartInstance.current = new Chart(ctx, config);

    return () => {
      chartInstance.current?.destroy();
    };
  }, [datasets, options, labels, typeChart]);

  return <canvas ref={chartRef}></canvas>;
};

export default LineChart;
