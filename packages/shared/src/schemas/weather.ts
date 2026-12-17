import { z } from "zod";

// Treat empty strings as "not set" so missing required coords throw cleanly.
const Coord = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.coerce.number().finite(),
);

export const WeatherQuery = z.object({
  lat: Coord,
  lon: Coord,
});
export type WeatherQuery = z.infer<typeof WeatherQuery>;
