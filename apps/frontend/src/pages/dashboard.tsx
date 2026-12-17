import { useCallback, useEffect, useState } from "react";
import { Card, Carousel, Flex, Radio, Select, Spin, Tabs, Tag } from "antd";
import { TemperatureChart } from "../components/charts/TemperatureChart.js";
import { AllRainCities } from "../components/charts/AllRainCities.js";
import { AllPressureCities } from "../components/charts/AllPressureCities.js";
import { AllTempCities } from "../components/charts/AllTempCities.js";
import { AllWindCities } from "../components/charts/AllWindCities.js";
import { RainChart } from "../components/charts/RainChart.js";
import { TableWeatherIcon } from "../components/table-data/TableWeatherIcon.js";
import { WindChart } from "../components/charts/WindChart.js";
import { useForecastWeather } from "../hooks/useForecastWeather.js";
import {
  cities,
  currencies,
  metals,
  defaultDate,
  citiesOptions,
  cityColors,
} from "../lib/temp-data.js";
import { ExchangeChart } from "../components/charts/ExchangeChart.js";
import { useExchangeHistory } from "../hooks/useExchangeHistory.js";
import { SmileOutlined } from "@ant-design/icons";
import { DatePicker } from "antd";
import dayjs from "dayjs";
import { useCurrentExchange } from "../hooks/useCurrentExchange.js";
import { useExchangePryvatBank } from "../hooks/useExchangePryvatBank.js";
import logo from "../assets/logoPryvatBank.svg";
import TopPanel from "../components/TopPanel.js";
import Icon from "@mdi/react";
import {
  mdiThermometer,
  mdiWindPower,
  mdiWeatherRainy,
  mdiWeatherCloudyClock,
  mdiBank,
  mdiWeatherHurricane,
  mdiAccountCash,
  mdiGold,
} from "@mdi/js";
import { useAppSelector } from "../store/hooks.js";

interface CurrentExchangeRow {
  cc: string;
  txt: string;
  rate: number;
}

interface PryvatItem {
  ccy: string;
  buy: string;
  sale: string;
}

const DashboardPage = () => {
  const forecastWeather = useAppSelector(
    (state) => state.weatherData.forecastWeather as Record<string, unknown[]>
  );
  const citiesName = Object.keys(forecastWeather);
  const [startDate, setStartDate] = useState(defaultDate.startDate);
  const [endDate, setEndDate] = useState(defaultDate.endDate);

  const [startDateMetal, setStartDateMetal] = useState(defaultDate.startDate);
  const [endDateMetal, setEndDateMetal] = useState(defaultDate.endDate);

  const [loadingTempTab, setLoadingTempTab] = useState(false);

  const optionsNBU = [
    { label: "Currency", value: "currency" as const },
    { label: "Metal", value: "metal" as const },
  ];

  const [currency, setCurrency] = useState<"currency" | "metal">(optionsNBU[0]?.value ?? "currency");
  const onChangeCurrency = () => {
    setCurrency(currency === "currency" ? "metal" : "currency");
  };

  const [selectedCities, setSelectedCities] = useState<string[]>(["Львів", "Соснівка", "Дуброва"]);

  const tagRender = (props: {
    label: React.ReactNode;
    value: string;
    closable: boolean;
    onClose: (e: React.MouseEvent<HTMLElement, MouseEvent>) => void;
  }) => {
    const { label, value, closable, onClose } = props;
    const onPreventMouseDown = (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    return (
      <Tag
        color={cityColors[value] || "default"}
        onMouseDown={onPreventMouseDown}
        closable={closable}
        onClose={onClose}
        style={{ marginInlineEnd: 4 }}
      >
        {label}
      </Tag>
    );
  };

  const filteredCities = citiesName.filter((city) => selectedCities.includes(city));

  const [currentTab, setCurrentTab] = useState(1);

  const dateFormat = "YYYY-MM-DD";

  const { loadCityData } = useForecastWeather();
  const { loadExchangeHistoryData } = useExchangeHistory();
  const { loadCurrentExchangeData } = useCurrentExchange();
  const { loadCurrentExchangePBData } = useExchangePryvatBank();

  const exchangeHistory = useAppSelector((state) => state.exchange.exchangeHistory);
  const exchangeMetalHistory = useAppSelector((state) => state.exchange.exchangeMetalHistory);
  const exchangeCurrent = useAppSelector(
    (state) => state.exchange.currentExchange as { currentExchange?: CurrentExchangeRow[] }
  );

  const currentExchangePryvat24 = useAppSelector(
    (state) => state.exchange.currentExchangePryvat24 as { pryvat24?: PryvatItem[] }
  );
  const currentExchangeDepartmentsPB = useAppSelector(
    (state) => state.exchange.currentExchangeDepartmentsPB as { departmentsPB?: PryvatItem[] }
  );

  const smileIcon = <SmileOutlined />;
  const { RangePicker } = DatePicker;

  const onChangeDate = (_date: unknown, dateString: string | string[]) => {
    if (Array.isArray(dateString) && dateString[0] && dateString[0].length > 0) {
      setStartDate(dateString[0]);
      setEndDate(dateString[1] ?? "");
    }
  };
  const onChangeDateMetal = (_date: unknown, dateString: string | string[]) => {
    if (Array.isArray(dateString) && dateString[0] && dateString[0].length > 0) {
      setStartDateMetal(dateString[0]);
      setEndDateMetal(dateString[1] ?? "");
    }
  };

  const loadAllCitiesData = useCallback(() => {
    try {
      setLoadingTempTab(true);
      cities.forEach((item) => {
        loadCityData({ name: item.name, lat: item.lat, lon: item.lon });
      });
    } catch (e) {
      console.error("Помилка завантаження крипто даних:", e);
    } finally {
      setLoadingTempTab(false);
    }
  }, [loadCityData]);

  const loadAllCurrencies = useCallback(() => {
    currencies.forEach((item) => {
      loadExchangeHistoryData({
        startDate: startDate.replaceAll("-", ""),
        endDate: endDate.replaceAll("-", ""),
        valCode: item.valCode,
        type: "valute",
      });
    });
  }, [loadExchangeHistoryData, endDate, startDate]);

  const loadAllMetalValues = useCallback(() => {
    metals.forEach((item) => {
      loadExchangeHistoryData({
        startDate: startDateMetal.replaceAll("-", ""),
        endDate: endDateMetal.replaceAll("-", ""),
        valCode: item.valCode,
        type: "metal",
      });
    });
  }, [loadExchangeHistoryData, endDateMetal, startDateMetal]);

  useEffect(() => {
    loadAllCitiesData();
    loadAllCurrencies();
    loadAllMetalValues();
    loadCurrentExchangeData();
    loadCurrentExchangePBData({ type: "pryvat24" });
    loadCurrentExchangePBData({ type: "pryvatbank" });
  }, [
    loadAllCitiesData,
    loadAllCurrencies,
    loadAllMetalValues,
    loadCurrentExchangeData,
    loadCurrentExchangePBData,
  ]);

  const onChangeTab = (key: string) => {
    setCurrentTab(parseInt(key));
  };

  const PryvatBankTab = () => {
    return (
      <Card key="pryvat-bank-tab" title="Курс валют Приват Банк" className="pryvat-bank-tab">
        <div>
          <img src={logo} alt="Logo PryvatBank" className="logo-pryvat-bank" />
        </div>
        <div className="pryvat-bank-body">
          <Card key="pryvat-24" title="Приват24" className="pryvat-24">
            {currentExchangePryvat24?.pryvat24?.map((item, index) => (
              <Card key={index}>
                <div className="pryvat">
                  <div>
                    <img
                      className="flag"
                      src={`https://flagcdn.com/w320/${item.ccy
                        .substring(0, item.ccy.length - 1)
                        .toLowerCase()}.png`}
                      alt={`Flag of ${item.ccy}`}
                    />
                  </div>
                  <div className="price-pryvat">{`${item.buy} / ${item.sale}`}</div>
                </div>
              </Card>
            ))}
          </Card>

          <Card key="pryvat-department" title="Відділення" className="pryvat-department">
            {currentExchangeDepartmentsPB?.departmentsPB?.map((item, index) => (
              <Card key={index}>
                <div className="pryvat">
                  <div>
                    <img
                      className="flag"
                      src={`https://flagcdn.com/w320/${item.ccy
                        .substring(0, item.ccy.length - 1)
                        .toLowerCase()}.png`}
                      alt={`Flag of ${item.ccy}`}
                    />
                  </div>
                  <div className="price-pryvat">{`${item.buy} / ${item.sale}`}</div>
                </div>
              </Card>
            ))}
          </Card>
        </div>
      </Card>
    );
  };

  const CurrentExchangeTab = () => {
    return (
      <Card key="current-exchange-tab" title="Поточний курс валют НБУ" className="current-exchange-tab">
        <div title="Поточний курс валют" className="card-current">
          {exchangeCurrent?.currentExchange?.map((item) => (
            <div key={item.txt} className="exchanges">
              <Card title={item.txt} className="current-exchange-card">
                <div className="exchange-data">
                  <div>
                    <img
                      className="flag"
                      src={`https://flagcdn.com/w320/${item.cc
                        .substring(0, item.cc.length - 1)
                        .toLowerCase()}.png`}
                      alt={`Flag of ${item.cc}`}
                    />
                  </div>
                  <div className="price">{`${item.rate}`}</div>
                </div>
              </Card>
            </div>
          ))}
        </div>
      </Card>
    );
  };

  const ExchangeHistoryTab = () => {
    return (
      <div>
        <div className="chart-page-cards chart-page-body chart-wight">
          {currency === "currency" && (
            <Card key="AllExchange" title="Історичний курс валют" className="card-new">
              <RangePicker
                suffixIcon={smileIcon}
                onChange={onChangeDate}
                defaultValue={[dayjs(startDate, dateFormat), dayjs(endDate, dateFormat)]}
                format={dateFormat}
              />
              <ExchangeChart data={exchangeHistory as Record<string, { calcdate?: string; rate_per_unit?: number }[]>} type={"currencies"} />
            </Card>
          )}
          {currency !== "currency" && (
            <Card key="AllExchangeMetal" title="Історичний курс дорогоцінних металів" className="card-new">
              <RangePicker
                suffixIcon={smileIcon}
                onChange={onChangeDateMetal}
                defaultValue={[dayjs(startDateMetal, dateFormat), dayjs(endDateMetal, dateFormat)]}
                format={dateFormat}
              />
              <ExchangeChart data={exchangeMetalHistory as Record<string, { calcdate?: string; rate_per_unit?: number }[]>} type={"metals"} />
            </Card>
          )}
        </div>
      </div>
    );
  };

  const TemperatureTab = () => {
    return (
      <div className="chart-page-cards chart-page-body chart-wight">
        {loadingTempTab && (
          <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} />
        )}
        {!loadingTempTab && (
          <Carousel effect="fade" arrows autoplay autoplaySpeed={4000} speed={1000} dotPosition="right" infinite>
            {filteredCities.length > 0 &&
              filteredCities.map((item, index) => (
                <Card key={index} title={`Прогноз температури в ${item} на 5 днів`} className="card-new">
                  <TemperatureChart
                    data={forecastWeather[item] as { dt?: number; main: { temp: number; feels_like: number } }[]}
                    cityName={item}
                  />
                </Card>
              ))}
          </Carousel>
        )}
      </div>
    );
  };

  const AllRainTab = () => {
    return (
      <div className="chart-page-cards chart-page-body chart-wight">
        {loadingTempTab && (
          <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} />
        )}
        {!loadingTempTab && (
          <Carousel arrows draggable speed={4000} fade dotPosition="right" infinite={true}>
            <Card key="AllRainTab" title="Прогноз опадів на 5 днів" className="card-new">
              <AllRainCities data={forecastWeather as Record<string, { dt?: number; rain?: Record<string, number>; snow?: Record<string, number> }[]>} allCities={filteredCities} />
            </Card>
            <Card key="AllPressureCities" title="Прогноз атмосферного тиску на 5 днів" className="card-new">
              <AllPressureCities data={forecastWeather as Record<string, { dt?: number; main?: { pressure?: number } }[]>} allCities={filteredCities} />
            </Card>
            <Card key="AllTempCities" title="Прогноз температури на 5 днів" className="card-new">
              <AllTempCities data={forecastWeather as Record<string, { dt?: number; main?: { temp?: number } }[]>} allCities={filteredCities} />
            </Card>
            <Card key="AllWindsCities" title="Прогноз швидкості вітру на 5 днів" className="card-new">
              <AllWindCities data={forecastWeather as Record<string, { dt?: number; wind?: { speed?: number } }[]>} allCities={filteredCities} />
            </Card>
          </Carousel>
        )}
      </div>
    );
  };

  const RainTab = () => {
    return (
      <div className="chart-page-cards chart-page-body chart-wight">
        {!loadingTempTab && (
          <Carousel arrows draggable speed={4000} fade dotPosition="right" infinite={true}>
            {filteredCities.length > 0 &&
              filteredCities.map((item, index) => (
                <Card key={index} title={`Прогноз опадів в ${item} на 5 днів`} className="card-new">
                  <RainChart
                    data={forecastWeather[item] as { dt?: number; rain?: Record<string, number>; snow?: Record<string, number> }[]}
                    cityName={item}
                  />
                </Card>
              ))}
          </Carousel>
        )}
      </div>
    );
  };

  const InDetail = () => {
    return (
      <div className="in-detail-page-block">
        {loadingTempTab && (
          <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} />
        )}
        {!loadingTempTab && (
          <Carousel arrows draggable speed={3000} fade dotPosition="right" infinite={true}>
            {filteredCities.length > 0 &&
              filteredCities.map((item, index) => (
                <Card key={`${item} + ${index}`} title={`Детально про погоду в ${item} на 5 днів`}>
                  <TableWeatherIcon
                    // TODO(types): align with @pkg/shared OpenWeather schema once defined.
                    data={forecastWeather[item] as Parameters<typeof TableWeatherIcon>[0]["data"]}
                  />
                </Card>
              ))}
          </Carousel>
        )}
      </div>
    );
  };

  const WindTab = () => {
    return (
      <div className="chart-page-cards chart-page-body chart-wight">
        {loadingTempTab && (
          <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} />
        )}
        {!loadingTempTab && (
          <Carousel arrows draggable speed={3000} fade dotPosition="right" infinite={true}>
            {filteredCities.length > 0 &&
              filteredCities.map((item) => (
                <Card key={item} title={`Прогноз вітрів в ${item} на 5 днів`} className="card-new">
                  <WindChart
                    data={forecastWeather[item] as { dt?: number; wind: { speed: number; gust?: number } }[]}
                    cityName={item}
                  />
                </Card>
              ))}
          </Carousel>
        )}
      </div>
    );
  };

  return (
    <div className="dashboard-tabs">
      <TopPanel />
      <div className="chart-card-title">
        <h1>Dashboard</h1>
        {currentTab === 8 && (
          <Flex vertical gap="middle">
            <Radio.Group
              block
              onChange={onChangeCurrency}
              options={optionsNBU}
              defaultValue="currency"
              optionType="button"
              buttonStyle="solid"
            />
          </Flex>
        )}
        {currentTab < 6 && (
          <Select
            mode="multiple"
            tagRender={tagRender}
            value={selectedCities}
            onChange={setSelectedCities}
            style={{ width: "100%" }}
            options={citiesOptions}
            className="select-cities"
          />
        )}
      </div>
      <div className="custom-scroll-tabs">
        <Tabs
          onChange={onChangeTab}
          className="dashboard-tabs-list"
          style={{ maxWidth: "100%" }}
          type="line"
          items={[
            { label: <Icon path={mdiThermometer} size={1} />, key: "1", children: <TemperatureTab /> },
            { label: <Icon path={mdiWindPower} size={1} />, key: "2", children: <WindTab /> },
            { label: <Icon path={mdiWeatherRainy} size={1} />, key: "3", children: <RainTab /> },
            { label: <Icon path={mdiWeatherCloudyClock} size={1} />, key: "4", children: <AllRainTab /> },
            { label: <Icon path={mdiWeatherHurricane} size={1} />, key: "5", children: <InDetail /> },
            { label: <Icon path={mdiAccountCash} size={1} />, key: "6", children: <CurrentExchangeTab /> },
            { label: <Icon path={mdiBank} size={1} />, key: "7", children: <PryvatBankTab /> },
            { label: <Icon path={mdiGold} size={1} />, key: "8", children: <ExchangeHistoryTab /> },
          ]}
        />
      </div>
    </div>
  );
};

export default DashboardPage;
