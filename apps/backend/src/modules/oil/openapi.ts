import { z } from "zod";
import {
  OilHistoryQuery,
  OilMark,
  OilPriceRowSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["oil"];
const security = [{ bearerAuth: [] }];

const ParseAllResultSchema = z.array(z.object({
  mark: OilMark,
  counts: z.object({
    inserted: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
  }),
}));

registry.registerPath({
  method: "get",
  path: "/oil",
  tags,
  security,
  summary: "Oil price history for a given mark and date range",
  request: { query: OilHistoryQuery },
  responses: {
    200: jsonResponse(z.array(OilPriceRowSchema), "Daily oil prices"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "post",
  path: "/oil/parse-brent",
  tags,
  security,
  summary: "Trigger a scrape that ingests prices for all oil marks",
  responses: {
    200: jsonResponse(ParseAllResultSchema, "Per-mark upsert counts (inserted/updated/unchanged)"),
    ...errorResponses(401, 502),
  },
});
