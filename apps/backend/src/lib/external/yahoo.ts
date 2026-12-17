import { call } from "./_axios.js";

export function yahoo(rapidApiKey: string) {
  return {
    timeSeries: (symbol: string, region: string) => call<unknown>({
      url: "https://apidojo-yahoo-finance-v1.p.rapidapi.com/stock/v2/get-timeseries",
      params: { symbol, region },
      headers: { "x-rapidapi-key": rapidApiKey, "x-rapidapi-host": "apidojo-yahoo-finance-v1.p.rapidapi.com" },
    }, "Yahoo timeSeries"),
  };
}
