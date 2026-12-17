import { z } from "zod";

// YYYYMMDD date string
const NbuDate = z.string().regex(/^\d{8}$/, "expected YYYYMMDD");

export const ExchangeHistoryQuery = z.object({
  start: NbuDate,
  end: NbuDate,
  valcode: z.string().min(1).max(8),
});
export type ExchangeHistoryQuery = z.infer<typeof ExchangeHistoryQuery>;
