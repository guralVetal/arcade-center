import { z } from "zod";
import {
  WeatherQuery,
  WeatherCurrentSchema,
  WeatherForecastSchema,
  AirPollutionSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["weather"];
const security = [{ bearerAuth: [] }];

registry.registerPath({
  method: "get",
  path: "/weather/current",
  tags,
  security,
  summary: "OpenWeather current observation for coordinates",
  request: { query: WeatherQuery },
  responses: {
    200: jsonResponse(WeatherCurrentSchema, "Current weather payload from OpenWeather"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/weather/forecast",
  tags,
  security,
  summary: "OpenWeather 5-day / 3-hour forecast for coordinates",
  request: { query: WeatherQuery },
  responses: {
    200: jsonResponse(WeatherForecastSchema, "Forecast payload from OpenWeather"),
    ...errorResponses(400, 401, 502),
  },
});

registry.registerPath({
  method: "get",
  path: "/weather/air-pollution",
  tags,
  security,
  summary: "OpenWeather air pollution payload for coordinates",
  request: { query: WeatherQuery },
  responses: {
    200: jsonResponse(AirPollutionSchema, "Air pollution payload from OpenWeather"),
    ...errorResponses(400, 401, 502),
  },
});

const TileLayerEnum = z.enum(["precipitation_new", "clouds_new", "temp_new", "wind_new"]);
const TileZoom = z.coerce.number().int().min(0).max(20);
const TileXY = z.coerce.number().int().min(0);

registry.registerPath({
  method: "get",
  path: "/weather/radar-tile/{layer}/{z}/{x}/{y}",
  tags,
  summary: "OpenWeather map tile (binary PNG), proxied to keep the API key server-side",
  request: {
    params: z.object({
      layer: TileLayerEnum,
      z: TileZoom.openapi({ description: "Zoom level (0..20)" }),
      x: TileXY,
      y: TileXY,
    }),
  },
  responses: {
    200: { description: "Binary PNG tile", content: { "image/png": { schema: { type: "string", format: "binary" } } } },
    ...errorResponses(400, 502),
  },
});
