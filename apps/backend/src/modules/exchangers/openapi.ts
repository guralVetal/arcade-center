import { z } from "zod";
import {
  ExchangerCurrency,
  ExchangersHistoryQuery,
  ExchangersLatestQuery,
  ExchangerRowSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["exchangers"];
const security = [{ bearerAuth: [] }];

const ParseResultSchema = z.array(z.object({
  currency: ExchangerCurrency,
  count: z.number().int().nonnegative(),
}));

registry.registerPath({
  method: "get",
  path: "/exchangers_lviv",
  tags,
  security,
  summary: "Lviv exchanger history (optionally bounded by a date range)",
  request: { query: ExchangersHistoryQuery },
  responses: {
    200: jsonResponse(z.array(ExchangerRowSchema), "Exchanger rows"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/exchangers_lviv/latest",
  tags,
  security,
  summary: "Latest snapshot of Lviv exchangers for a currency",
  request: { query: ExchangersLatestQuery },
  responses: {
    200: jsonResponse(z.array(ExchangerRowSchema), "Latest exchanger rows"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "post",
  path: "/exchangers_lviv/parse",
  tags,
  security,
  summary: "Trigger a fresh exchanger scrape and ingest",
  responses: {
    200: jsonResponse(ParseResultSchema, "Per-currency insert count for the scraper run"),
    ...errorResponses(401, 502),
  },
});
