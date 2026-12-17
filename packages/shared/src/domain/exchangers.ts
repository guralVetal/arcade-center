import { z } from "zod";

export const ExchangerCurrency = z.enum(["usd", "eur"]);
export type ExchangerCurrency = z.infer<typeof ExchangerCurrency>;

export const ExchangerRowSchema = z.object({
  id: z.number(),
  name: z.string().nullable(),
  buy_rate: z.number().nullable(),
  sell_rate: z.number().nullable(),
  address: z.string().nullable(),
  work_hours: z.string().nullable(),
  rating: z.number().nullable(),
  phone: z.string().nullable(),
  updated_time: z.string().nullable(),
  created_at: z.string(),
});
export type ExchangerRow = z.infer<typeof ExchangerRowSchema>;
