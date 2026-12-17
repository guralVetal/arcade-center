import { z } from "zod";
import { ExchangerCurrency } from "../domain/exchangers.js";

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ExchangersHistoryQuery = z.object({
  currency: ExchangerCurrency.default("usd"),
  start_day: IsoDate.optional(),
  end_day: IsoDate.optional(),
}).refine(
  (q) => (q.start_day === undefined) === (q.end_day === undefined),
  { message: "start_day and end_day must both be provided or both omitted" },
);
export type ExchangersHistoryQuery = z.infer<typeof ExchangersHistoryQuery>;

export const ExchangersLatestQuery = z.object({
  currency: ExchangerCurrency.default("usd"),
});
export type ExchangersLatestQuery = z.infer<typeof ExchangersLatestQuery>;
