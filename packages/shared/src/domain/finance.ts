import { z } from "zod";

export const GoverlaTickPointSchema = z.object({
  close: z.number(),
  updatedAt: z.string(),
  __typename: z.string().optional(),
}).passthrough();
export const CryptocurrencyHistorySchema = z.object({
  data: z.object({
    tickersHistory: z.object({
      bid: z.array(GoverlaTickPointSchema),
      ask: z.array(GoverlaTickPointSchema),
      __typename: z.string().optional(),
    }).passthrough(),
  }).passthrough(),
}).passthrough();
export type CryptocurrencyHistory = z.infer<typeof CryptocurrencyHistorySchema>;
