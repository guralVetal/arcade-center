import axios from "axios";
import * as cheerio from "cheerio";
import type { ExchangerCurrency } from "@pkg/shared";

export interface ExchangerScrape {
  name: string;
  address: string;
  buy_rate: number;
  sell_rate: number;
  work_hours: string;
  rating: string | null;
  phone: string;
  updated_time: string;
}

const URL_FOR = (currency: ExchangerCurrency) =>
  `https://minfin.com.ua/ua/currency/auction/exchanger/${currency}/buy/lvov/`;

export async function scrapeExchangersLviv(
  currency: ExchangerCurrency
): Promise<ExchangerScrape[]> {
  const { data: html } = await axios.get<string>(URL_FOR(currency), { timeout: 30_000 });
  const $ = cheerio.load(html);

  const out: ExchangerScrape[] = [];
  $(".exchanges-page--card").each((_i, el) => {
    const $el = $(el);
    const buy = $el.find('.point-currency__rate > div[data-active="true"]').first().text().trim().replace(",", ".");
    const sell = $el.find('.point-currency__rate > div[data-active="false"]').first().text().trim().replace(",", ".");
    const name = $el.find(".exchangerInfo__name").first().text().trim().replace(/Обмінник/, "").trim();
    const address = $el.find(".card-address").first().text().trim();
    const workHours = $el.find(".styles__PointSchedule-sc-1mxpakr-0").text().trim();
    const rating = $el.find(".ratingCommon").text().trim() || null;
    const phone = $el.find(".styles__PhoneNumber-x505jj-13").text().replace(/\s+/g, " ").trim();
    const updated = $el.find(".styles__Time-x505jj-8").text().trim();

    const buyRate = buy ? parseFloat(buy) : NaN;
    const sellRate = sell ? parseFloat(sell) : NaN;

    if (name && address && Number.isFinite(buyRate) && Number.isFinite(sellRate)) {
      out.push({
        name, address,
        buy_rate: buyRate, sell_rate: sellRate,
        work_hours: workHours, rating, phone, updated_time: updated,
      });
    }
  });

  return out;
}
