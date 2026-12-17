import { call } from "./_axios.js";

export const nbu = {
  current: () => call<unknown>({ url: "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json" }, "NBU current"),
  history: (start: string, end: string, valcode: string) =>
    call<unknown>({
      url: "https://bank.gov.ua/NBU_Exchange/exchange_site",
      params: { start, end, valcode, sort: "exchangedate", order: "asc", json: "" },
    }, "NBU history"),
};
