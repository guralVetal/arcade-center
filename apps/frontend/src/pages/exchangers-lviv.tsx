import { useCallback, useEffect, useState } from "react";
import CollapseItem from "../components/CollapseItem.js";
import { api } from "../api/endpoints.js";
import dayjs from "dayjs";
import { defaultDate, parsingCurrencies } from "../lib/temp-data.js";
import { Card, Flex, Switch, Tabs, Radio } from "antd";
import { TableForm } from "../components/Table.js";
import { AllObminykyLvivChart } from "../components/charts/AllObminykyLvivChart.js";
import TopPanel from "../components/TopPanel.js";
import type { ExchangerCurrency } from "@pkg/shared";

interface ObminykyRow {
  id?: number | string;
  name?: string;
  buy_rate?: number;
  sell_rate?: number;
  address?: string;
  phone?: string;
  rating?: number;
  updated_time?: string;
  created_at?: string;
}

const ExchangersLvivPage = () => {
  const [obminykyLast, setObminykyLast] = useState<Record<string, ObminykyRow[]>>({});
  const [obminykyAll, setObminykyAll] = useState<Record<string, ObminykyRow[]>>({});
  const [collapseMode, setCollapseMode] = useState(true);
  const [currency, setCurrency] = useState<"usd" | "eur">("usd");

  const [startDate, setStartDate] = useState(defaultDate.startDate);
  const [endDate, setEndDate] = useState(defaultDate.nextDate);

  const options = [
    { label: "USD", value: "usd" as const },
    { label: "EUR", value: "eur" as const },
  ];

  const onChange = () => {
    setCollapseMode(!collapseMode);
  };

  const onChangeCurrency = () => {
    setCurrency(currency === "usd" ? "eur" : "usd");
  };

  const onChangeTab = (_key: string) => {
    // no-op
  };

  const columns = [
    { title: "Назва", dataIndex: "name", key: "name" },
    {
      title: "Купівля",
      dataIndex: "buy_rate",
      key: "buy_rate",
      sorter: (a: ObminykyRow, b: ObminykyRow) => (a.buy_rate ?? 0) - (b.buy_rate ?? 0),
    },
    {
      title: "Продажа",
      dataIndex: "sell_rate",
      key: "sell_rate",
      sorter: (a: ObminykyRow, b: ObminykyRow) => (a.sell_rate ?? 0) - (b.sell_rate ?? 0),
    },
    { title: "Адреса", dataIndex: "address", key: "address" },
    { title: "Телефон", dataIndex: "phone", key: "phone" },
    {
      title: "Рейтинг",
      dataIndex: "rating",
      key: "rating",
      sorter: (a: ObminykyRow, b: ObminykyRow) => (a.rating ?? 0) - (b.rating ?? 0),
    },
    { title: "Оновлено", dataIndex: "updated_time", key: "updated_time" },
    {
      title: "Станом на",
      dataIndex: "created_at",
      key: "created_at",
      render: (value?: string) => (value ? dayjs(value).add(3, "hour").format("YYYY-MM-DD HH:mm:ss") : ""),
    },
  ];

  const loadLastData = useCallback(async () => {
    try {
      const allData = await Promise.all(
        parsingCurrencies.map(async (f) => {
          const data = (await api.exchangersLviv.latest({ currency: f as ExchangerCurrency })) as unknown as ObminykyRow[];
          return { [f]: data };
        })
      );
      const mergedData: Record<string, ObminykyRow[]> = Object.assign({}, ...allData);
      setObminykyLast(mergedData);
    } catch (e) {
      console.log("Помилка завантаження даних з обмінників:", e);
    }
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const allData = await Promise.all(
        parsingCurrencies.map(async (d) => {
          const data = (await api.exchangersLviv.history({
            currency: d as ExchangerCurrency,
            start_day: startDate,
            end_day: endDate,
          })) as unknown as ObminykyRow[];
          return { [d]: data };
        })
      );
      const mergedData: Record<string, ObminykyRow[]> = Object.assign({}, ...allData);
      setObminykyAll(mergedData);
    } catch (e) {
      console.log("Помилка завантаження всіх даних з обмінників:", e);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void loadLastData();
    void loadAllData();
  }, [loadLastData, loadAllData]);

  const getLastObminykyData = async () => {
    try {
      await api.exchangersLviv.parse();
      await loadLastData();
      await loadAllData();
    } catch (error) {
      console.error("❌ Помилка при POST-запиті при отриманні даних від обмінників:", error);
    }
  };

  const LastDataTab = () => {
    return [currency].map((item) => (
      <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
        <TableForm<ObminykyRow> data={obminykyLast[item] ?? []} columns={columns} scroll={{ y: 400 }} />
      </Card>
    ));
  };

  const PurchaseHistoryTab = () => {
    return [currency].map((item) => (
      <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
        <AllObminykyLvivChart data={(obminykyAll[item] ?? []) as Parameters<typeof AllObminykyLvivChart>[0]["data"]} type={"buy_rate"} className="obminyky-chart" />
      </Card>
    ));
  };

  const SaleHistoryTab = () => {
    return [currency].map((item) => (
      <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
        <AllObminykyLvivChart data={(obminykyAll[item] ?? []) as Parameters<typeof AllObminykyLvivChart>[0]["data"]} type={"sell_rate"} className="obminyky-chart" />
      </Card>
    ));
  };

  return (
    <div className="collapse-tab">
      <TopPanel />
      <div className="collapse-card-title">
        <h1>Дані по обмінниках міста Львів</h1>
        {!collapseMode && (
          <Flex vertical gap="middle">
            <Radio.Group
              block
              onChange={onChangeCurrency}
              options={options}
              defaultValue="usd"
              optionType="button"
              buttonStyle="solid"
            />
          </Flex>
        )}

        <div className="switch-collapse-on-off">
          <span className="button-refresh" onClick={getLastObminykyData}>
            &#128260;
          </span>
          <Switch defaultChecked onChange={onChange} />
        </div>
      </div>

      {collapseMode && (
        <CollapseItem
          dataTable={obminykyLast as unknown as Record<string, Record<string, unknown>[]>}
          obminykyAll={obminykyAll as unknown as Record<string, Record<string, unknown>[]>}
          columns={columns}
          startDate={startDate}
          endDate={endDate}
          setStartDate={setStartDate}
          setEndDate={setEndDate}
        />
      )}
      {!collapseMode && (
        <div className="collapse-tb">
          <Tabs
            onChange={onChangeTab}
            className="dashboard-tbs"
            type="card"
            items={[
              { label: "Останні дані", key: "1", children: <LastDataTab /> },
              { label: "Історія купівель", key: "2", children: <PurchaseHistoryTab /> },
              { label: "Історія продаж", key: "3", children: <SaleHistoryTab /> },
            ]}
          />
        </div>
      )}
    </div>
  );
};

export default ExchangersLvivPage;
