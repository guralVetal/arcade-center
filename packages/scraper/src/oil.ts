import axios from "axios";
import * as cheerio from "cheerio";
import type { OilMark } from "@pkg/shared";

export interface OilScrapePoint {
  // raw scraped date in DD.MM.YYYY (transform to ISO downstream)
  date: string;
  price: number;
  change: number | null;
  percent: number | null;
}

export async function scrapeOil(mark: OilMark): Promise<OilScrapePoint[]> {
  const url = `https://index.minfin.com.ua/ua/markets/oil/${mark}/`;
  const { data } = await axios.get<string>(url, { timeout: 30_000 });
  const $ = cheerio.load(data);

  const results: OilScrapePoint[] = [];
  $("tbody tr").each((_i, row) => {
    const tds = $(row).find("td");
    if (tds.length !== 4) return;

    const date = $(tds[0]!).clone().children().remove().end().text().trim();
    const price = parseFloat($(tds[1]!).text().replace(",", ".").trim());
    const change = parseFloat($(tds[2]!).text().replace(",", ".").trim());
    const percent = parseFloat($(tds[3]!).text().replace(",", ".").replace("%", "").trim());

    if (date && Number.isFinite(price)) {
      results.push({
        date,
        price,
        change: Number.isFinite(change) ? change : null,
        percent: Number.isFinite(percent) ? percent : null,
      });
    }
  });

  return results;
}

// Helper that downstream code uses to convert "DD.MM.YYYY" → "YYYY-MM-DD".
// Zero-pads day and month to 2 digits so the result is strictly ISO 8601.
export function toIsoDate(ddMmYyyy: string): string {
  const parts = ddMmYyyy.split(".");
  if (parts.length !== 3) throw new Error(`bad date: ${ddMmYyyy}`);
  const [day, month, year] = parts;
  if (!day || !month || !year) throw new Error(`bad date: ${ddMmYyyy}`);
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
