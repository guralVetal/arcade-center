import { z } from "zod";

// /api/exchange/current  — NBU statdirectory shape
export const NbuRateSchema = z.object({
  r030: z.number(),
  txt: z.string(),
  rate: z.number(),
  cc: z.string(),
  exchangedate: z.string(),
});
export type NbuRate = z.infer<typeof NbuRateSchema>;

// /api/exchange?start&end&valcode — NBU history shape
export const NbuExchangePointSchema = z.object({
  exchangedate: z.string(),
  r030: z.number(),
  cc: z.string(),
  txt: z.string(),
  enname: z.string().optional(),
  rate: z.number(),
  units: z.number().optional(),
  rate_per_unit: z.number().optional(),
  group: z.string().optional(),
  calcdate: z.string().optional(),
});
export type NbuExchangePoint = z.infer<typeof NbuExchangePointSchema>;

// /api/exchange/pryvatbank | /pryvat24
export const PrivatRateSchema = z.object({
  ccy: z.string(),
  base_ccy: z.string(),
  buy: z.string(),
  sale: z.string(),
});
export type PrivatRate = z.infer<typeof PrivatRateSchema>;
