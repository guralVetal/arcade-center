import { z } from "zod";

export const WeatherCurrentSchema = z.object({
  coord: z.object({ lon: z.number(), lat: z.number() }),
  weather: z.array(z.object({
    id: z.number(), main: z.string(), description: z.string(), icon: z.string(),
  })),
  main: z.object({
    temp: z.number(), feels_like: z.number(),
    temp_min: z.number(), temp_max: z.number(),
    pressure: z.number(), humidity: z.number(),
  }),
  wind: z.object({ speed: z.number(), deg: z.number() }).partial().optional(),
  dt: z.number(),
  name: z.string().optional(),
}).passthrough();
export type WeatherCurrent = z.infer<typeof WeatherCurrentSchema>;

export const WeatherForecastSchema = z.object({
  list: z.array(z.unknown()),
  city: z.unknown(),
}).passthrough();
export type WeatherForecast = z.infer<typeof WeatherForecastSchema>;

export const AirPollutionSchema = z.object({
  coord: z.object({ lon: z.number(), lat: z.number() }),
  list: z.array(
    z.object({
      dt: z.number(),
      main: z.object({
        aqi: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
      }),
      components: z.object({
        co: z.number().optional(),
        no: z.number().optional(),
        no2: z.number().optional(),
        o3: z.number().optional(),
        so2: z.number().optional(),
        pm2_5: z.number(),
        pm10: z.number(),
        nh3: z.number().optional(),
      }).passthrough(),
    }).passthrough(),
  ).min(1),
}).passthrough();
export type AirPollution = z.infer<typeof AirPollutionSchema>;
