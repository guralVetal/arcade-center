import { z } from "zod";
import {
  ExchangeHistoryQuery,
  NbuRateSchema,
  NbuExchangePointSchema,
  PrivatRateSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["exchange"];
const security = [{ bearerAuth: [] }];

registry.registerPath({
  method: "get",
  path: "/exchange",
  tags,
  security,
  summary: "NBU exchange-rate history for a currency",
  request: { query: ExchangeHistoryQuery },
  responses: {
    200: jsonResponse(z.array(NbuExchangePointSchema), "Daily NBU rates in the requested range"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/exchange/current",
  tags,
  security,
  summary: "Current NBU rates for all currencies",
  responses: {
    200: jsonResponse(z.array(NbuRateSchema), "Today's NBU rate sheet"),
    ...errorResponses(401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/exchange/pryvat24",
  tags,
  security,
  summary: "PrivatBank Privat24 cash rates",
  responses: {
    200: jsonResponse(z.array(PrivatRateSchema), "Privat24 cash buy/sell pairs"),
    ...errorResponses(401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/exchange/pryvatbank",
  tags,
  security,
  summary: "PrivatBank card rates",
  responses: {
    200: jsonResponse(z.array(PrivatRateSchema), "PrivatBank card buy/sell pairs"),
    ...errorResponses(401, 502),
  },
});
