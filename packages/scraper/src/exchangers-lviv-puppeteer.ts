/// <reference lib="dom" />

// Break-glass fallback for the Cheerio scraper in `exchangers-lviv.ts`. Returns
// only the minimal (name, buy_rate, sell_rate, address) subset of fields, vs
// the Cheerio sibling's 8 fields — expand selectors here if this fallback is
// ever wired into routes/cron because the Cheerio path stops working.

import { launchBrowser } from "./lib/browser.js";
import type { ExchangerCurrency } from "@pkg/shared";

export async function scrapeExchangersLviv_puppeteer(
  currency: ExchangerCurrency
): Promise<unknown[]> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const url = `https://minfin.com.ua/ua/currency/auction/exchanger/${currency}/buy/lvov/`;
    await page.goto(url, { waitUntil: "networkidle2", timeout: 30_000 });
    await page.waitForSelector(".exchanges-page--card", { timeout: 30_000 });

    return await page.evaluate(() => {
      const cards = document.querySelectorAll(".exchanges-page--card");
      const res: Record<string, unknown>[] = [];
      cards.forEach((card) => {
        const buyRate = (card.querySelectorAll('.point-currency__rate div[data-active="true"]')[0] as HTMLElement | undefined)
          ?.innerText.replace(",", ".");
        const sellRate = (card.querySelectorAll('.point-currency__rate div[data-active="false"]')[0] as HTMLElement | undefined)
          ?.innerText.replace(",", ".");
        const name = (card.querySelector(".exchangerInfo__name") as HTMLElement | null)?.innerText.trim();
        const address = (card.querySelector(".card-address") as HTMLElement | null)?.innerText.trim();
        res.push({
          name,
          buy_rate: buyRate ? parseFloat(buyRate) : null,
          sell_rate: sellRate ? parseFloat(sellRate) : null,
          address,
        });
      });
      return res;
    });
  } finally {
    await browser.close();
  }
}
