import { z } from "zod";
import { OilMark } from "../domain/oil.js";

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const OilHistoryQuery = z.object({
  mark: OilMark.default("brent"),
  start_day: IsoDate,
  end_day: IsoDate,
});
export type OilHistoryQuery = z.infer<typeof OilHistoryQuery>;
