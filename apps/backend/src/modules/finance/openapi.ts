import { z } from "zod";
import {
  CryptoQuery,
  CryptocurrencyHistorySchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["finance"];
const security = [{ bearerAuth: [] }];

const FinanceTimeSeriesQuery = z.object({
  symbol: z.string().default("IBM"),
  region: z.string().default("US"),
});

registry.registerPath({
  method: "get",
  path: "/finance/cryptocurrency",
  tags,
  security,
  summary: "Goverla cryptocurrency tick history",
  request: { query: CryptoQuery },
  responses: {
    200: jsonResponse(CryptocurrencyHistorySchema, "Goverla GraphQL response"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/finance",
  tags,
  security,
  summary: "Yahoo Finance time series (legacy passthrough)",
  request: { query: FinanceTimeSeriesQuery },
  responses: {
    200: jsonResponse(z.unknown(), "Raw Yahoo Finance response"),
    ...errorResponses(401, 502),
  },
});
