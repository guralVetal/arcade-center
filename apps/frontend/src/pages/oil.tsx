import { useCallback, useEffect, useState } from "react";
import { defaultDate, oilMarks } from "../lib/temp-data.js";
import { api } from "../api/endpoints.js";
import { OilChart } from "../components/charts/OilChart.js";
import { Alert, Card, DatePicker, Spin } from "antd";
import TopPanel from "../components/TopPanel.js";
import dayjs from "dayjs";
import { SmileOutlined } from "@ant-design/icons";
import type { OilMark } from "@pkg/shared";

interface OilRow {
  date?: string;
  price?: number;
}

export const OilPage = () => {
  const [oilData, setOilData] = useState<Record<string, OilRow[]> | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(defaultDate.startDate);
  const [endDate, setEndDate] = useState(defaultDate.endDate);
  const { RangePicker } = DatePicker;
  const smileIcon = <SmileOutlined />;
  const dateFormat = "YYYY-MM-DD";

  const onChangeDate = (_date: unknown, dateString: string | string[]) => {
    if (Array.isArray(dateString) && dateString[0] && dateString[0].length > 0) {
      setStartDate(dateString[0]);
      setEndDate(dateString[1] ?? "");
    }
  };

  const loadOilData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const allData = await Promise.all(
        oilMarks.map(async (d) => {
          const data = (await api.oil.history({
            mark: d as OilMark,
            start_day: startDate,
            end_day: endDate,
          })) as unknown as OilRow[];
          return { [d]: data };
        })
      );
      const mergedData: Record<string, OilRow[]> = Object.assign({}, ...allData);
      setOilData(mergedData);
    } catch (e) {
      setError("Не вдалося завантажити дані по нафті. Спробуйте пізніше.");
      console.error("Помилка завантаження крипто даних:", e);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void loadOilData();
    const interval = setInterval(() => {
      void loadOilData();
    }, 60 * 60 * 1000);
    return () => clearInterval(interval);
  }, [loadOilData]);

  const getNewOilData = async () => {
    try {
      await api.oil.parseBrent();
      await loadOilData();
    } catch (error) {
      console.error("❌ Помилка при POST-запиті при отриманні даних:", error);
    }
  };

  return (
    <div className="oil-tab">
      <TopPanel />
      <div className="oil-card-title">
        <h1>Нафта</h1>
        <span className="button-refresh" onClick={() => void getNewOilData()} title="Оновити">
          &#128260;
        </span>
      </div>

      {loading && (
        <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} fullscreen />
      )}
      {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 20 }} />}

      {!loading && !error && (
        <Card key="oil-chart" title="Динаміка цін на нафту" className="oil-card">
          <RangePicker
            suffixIcon={smileIcon}
            onChange={onChangeDate}
            defaultValue={[dayjs(startDate, dateFormat), dayjs(endDate, dateFormat)]}
            format={dateFormat}
          />
          <OilChart data={oilData} marks={[...oilMarks]} />
        </Card>
      )}
    </div>
  );
};
