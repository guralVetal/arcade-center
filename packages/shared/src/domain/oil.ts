import { z } from "zod";

export const OilMark = z.enum(["brent", "urals", "wti"]);
export type OilMark = z.infer<typeof OilMark>;

export const OilPriceRowSchema = z.object({
  id: z.number(),
  date: z.string(),
  price: z.number(),
  change: z.number().nullable(),
  percent: z.number().nullable(),
});
export type OilPriceRow = z.infer<typeof OilPriceRowSchema>;
