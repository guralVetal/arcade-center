import { Card, Carousel, Collapse, DatePicker } from "antd";
import { TableForm } from "./Table.js";
import { AllObminykyLvivChart } from "./charts/AllObminykyLvivChart.js";
import { parsingCurrencies } from "../lib/temp-data.js";
import dayjs from "dayjs";
import { SmileOutlined } from "@ant-design/icons";

// TODO(types): tighten when chart/table column types are stabilized
type AnyRow = Record<string, unknown>;
import type { TableProps } from "antd";

interface CollapseItemProps {
  dataTable: Record<string, AnyRow[]>;
  obminykyAll: Record<string, AnyRow[]>;
  columns: TableProps<AnyRow>["columns"];
  startDate: string;
  endDate: string;
  setStartDate: (v: string) => void;
  setEndDate: (v: string) => void;
}

const CollapseItem = ({
  dataTable,
  obminykyAll,
  columns,
  startDate,
  endDate,
  setStartDate,
  setEndDate,
}: CollapseItemProps) => {
  const smileIcon = <SmileOutlined />;
  const { RangePicker } = DatePicker;
  const dateFormat = "YYYY-MM-DD";

  const onChangeDate = (_date: unknown, dateString: string | string[]) => {
    if (Array.isArray(dateString) && dateString[0] && dateString[0].length > 0) {
      setStartDate(dateString[0]);
      setEndDate(dateString[1] ?? "");
    }
  };

  const onChange = (key: string | string[]) => {
    console.log(key);
  };

  const items = [
    {
      key: "1",
      label: "Останні дані",
      children: (
        <Carousel arrows draggable speed={1000} fade dotPosition="right" infinite={false}>
          {parsingCurrencies?.map((item) => (
            <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
              <TableForm data={dataTable[item] ?? []} columns={columns} />
            </Card>
          ))}
        </Carousel>
      ),
    },
    {
      key: "2",
      label: "Історія купівель",
      children: (
        <div>
          <RangePicker
            suffixIcon={smileIcon}
            onChange={onChangeDate}
            defaultValue={[dayjs(startDate, dateFormat), dayjs(endDate, dateFormat)]}
            format={dateFormat}
          />
          <Carousel arrows draggable speed={2000} fade dotPosition="right" infinite={false}>
            {parsingCurrencies?.map((item) => (
              <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
                <AllObminykyLvivChart data={obminykyAll[item] ?? []} type={"buy_rate"} className="obminyky-chart" />
              </Card>
            ))}
          </Carousel>
        </div>
      ),
    },
    {
      key: "3",
      label: "Історія продажі",
      children: (
        <div>
          <RangePicker
            suffixIcon={smileIcon}
            onChange={onChangeDate}
            defaultValue={[dayjs(startDate, dateFormat), dayjs(endDate, dateFormat)]}
            format={dateFormat}
          />
          <Carousel arrows draggable speed={2000} fade dotPosition="right" infinite={false}>
            {parsingCurrencies?.map((item) => (
              <Card key={item} title={item === "usd" ? "Інформація по долару" : "Інформація по євру"}>
                <AllObminykyLvivChart data={obminykyAll[item] ?? []} type={"sell_rate"} className="obminyky-chart" />
              </Card>
            ))}
          </Carousel>
        </div>
      ),
    },
  ];

  return (
    <>
      {parsingCurrencies.length > 0 && (
        <Collapse className="Collapse-item" items={items} defaultActiveKey={[]} onChange={onChange} />
      )}
    </>
  );
};

export default CollapseItem;
