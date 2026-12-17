import LineChart from "./LineChart.js";

export const SalesChart = () => {
  const labels = ["Січ", "Лют", "Бер", "Кві", "Тра", "Чер"];
  const datasets = [
    {
      label: "Продажі",
      data: [10, 20, 15, 25, 30, 40],
      borderColor: "rgba(75, 192, 192, 1)",
      backgroundColor: "rgba(75, 192, 192, 0.2)",
      borderWidth: 2,
      tension: 0.4,
      pointRadius: 5,
      pointBackgroundColor: "rgba(75, 192, 192, 1)",
    },
  ];

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "top" as const },
      title: { display: true, text: "Графік продажів за півроку" },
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
