import { z } from "zod";

export const CryptoQuery = z.object({
  id: z.string().min(1),
  resolution: z.enum(["RESOLUTION_5_MINUTES", "RESOLUTION_30_MINUTES", "RESOLUTION_HOUR", "RESOLUTION_DAY"])
    .default("RESOLUTION_30_MINUTES"),
});
export type CryptoQuery = z.infer<typeof CryptoQuery>;
