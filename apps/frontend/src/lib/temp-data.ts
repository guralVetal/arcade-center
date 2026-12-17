import dayjs from "dayjs";

export const defaultDate = {
  startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
  endDate: dayjs(new Date()).format("YYYY-MM-DD"),
  nextDate: dayjs().add(1, 'day').format('YYYY-MM-DD'),
  startDateNextMonth: dayjs().add(1, 'month').startOf('month').format('YYYY-MM-DD'),
};

export const parsingCurrencies = ["usd", "eur"] as const;

export const oilMarks = ["brent", "urals", "wti"] as const;

export interface CryptoCurrency {
  id: string;
  name: string;
}

export const cryptoCurrencies: CryptoCurrency[] = [
  { id: "40f7aa47523349deb54e4c45b5f5c596", name: "Бітко́йн" },
  { id: "940f057458f8488bb57ea9a2922eef44", name: "Ethereum" },
  { id: "04a51fc01902444fa95bdf42df1a759d", name: "DOGE" },
  { id: "172045a24a9549a0ae7a1e097472cc1f", name: "XRP" },
  { id: "fcf9a0ea120f4324a28a5fc61cb33afb", name: "Форк Біткойна BCH" },
];

export const unnecessaryData = ["XDR", "XAU", "XAG", "XPD", "XPT"];

export interface City {
  id: number;
  name: string;
  lat: number;
  lon: number;
}

export const cities: City[] = [
  { id: 0, name: "Львів", lat: 49.78800804599878, lon: 24.019422254484915 },
  { id: 1, name: "Соснівка", lat: 50.29042578778055, lon: 24.250985828749155 },
  { id: 2, name: "Дуброва", lat: 49.52136036757208, lon: 24.078246309925134 },
  { id: 3, name: "Шептицький", lat: 50.391, lon: 24.2351 },
  { id: 4, name: "Київ", lat: 50.4333, lon: 30.5167 },
  { id: 5, name: "Одеса", lat: 46.4775, lon: 30.7326 },
];

export interface Currency {
  id: number;
  valCode: string;
  name: string;
}

export const currencies: Currency[] = [
  { id: 0, valCode: "usd", name: "Долар США" },
  { id: 1, valCode: "eur", name: "Євро" },
  { id: 2, valCode: "GBP", name: "Фунт стерлінгів" },
  { id: 3, valCode: "CAD", name: "Канадський долар" },
];

export const metals: Currency[] = [
  { id: 0, name: "Золото", valCode: "XAU" },
  { id: 1, name: "Срібло", valCode: "XAG" },
  { id: 2, name: "Платина", valCode: "XPT" },
  { id: 3, name: "Паладій", valCode: "XPD" },
];

export const colors: string[] = [
  "rgba(255, 99, 132, 1)",
  "rgba(54, 162, 235, 1)",
  "rgba(255, 206, 86, 1)",
  "rgba(75, 192, 192, 1)",
  "rgba(153, 102, 255, 1)",
  "rgba(255, 159, 64, 1)",
  "rgba(199, 199, 199, 1)",
  "rgba(83, 102, 255, 1)",
  "rgba(255, 102, 204, 1)",
  "rgba(102, 255, 102, 1)",
  "rgba(255, 204, 102, 1)",
  "rgba(0, 204, 204, 1)",
  "rgba(204, 0, 102, 1)",
  "rgba(255, 51, 0, 1)",
  "rgba(51, 153, 255, 1)",
  "rgba(0, 204, 102, 1)",
  "rgba(255, 102, 0, 1)",
  "rgba(102, 0, 204, 1)",
  "rgba(255, 255, 102, 1)",
  "rgba(0, 153, 153, 1)",
];

export const cityColors: Record<string, string> = {
  "Львів": "magenta",
  "Соснівка": "volcano",
  "Дуброва": "green",
  "Шептицький": "cyan",
  "Київ": "blue",
  "Одеса": "purple",
};

export const citiesOptions = [
  { value: "Львів" },
  { value: "Соснівка" },
  { value: "Дуброва" },
  { value: "Шептицький" },
  { value: "Київ" },
  { value: "Одеса" },
];

// Sample fixtures used by example pages — typed as unknown to avoid pulling in a full schema.
// TODO(types): tighten if/when these fixtures are referenced for non-display logic.
export const currentWeatherData: unknown = {
  base: "stations",
  clouds: { all: 100 },
  cod: 200,
  coord: { lat: 49.8383, lon: 24.0232 },
  dt: 1696489826,
  id: 702550,
  main: {
    feels_like: 11.2,
    grnd_level: 991,
    humidity: 64,
    pressure: 1025,
    sea_level: 1025,
    temp: 12.25,
    temp_max: 12.25,
    temp_min: 12.25,
  },
  name: "Львів",
  sys: { country: "UA", sunrise: 1696480139, sunset: 1696521344 },
  timezone: 10800,
  visibility: 10000,
  weather: [{ description: "overcast clouds", icon: "04d", id: 804, main: "Clouds" }],
  wind: { deg: 232, gust: 6.37, speed: 3.76 },
};

export const forecastData: unknown = {
  cod: "200",
  message: 0,
  cnt: 0,
  list: [],
  city: {
    id: 693193,
    name: "Solonka",
    coord: { lat: 49.788, lon: 24.0194 },
    country: "UA",
    population: 3391,
    timezone: 10800,
    sunrise: 1696912599,
    sunset: 1696952709,
  },
};
