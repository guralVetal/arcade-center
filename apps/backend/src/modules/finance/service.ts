import { goverla } from "../../lib/external/goverla.js";
import { yahoo } from "../../lib/external/yahoo.js";
import type { AppEnv } from "../../config/env.js";

export function financeService(env: AppEnv) {
  const yh = yahoo(env.RAPIDAPI_KEY);
  return {
    cryptocurrency: (id: string, resolution: string) => goverla.cryptoHistory(id, resolution),
    timeSeries: (symbol: string, region: string) => yh.timeSeries(symbol, region),
  };
}
export type FinanceService = ReturnType<typeof financeService>;
