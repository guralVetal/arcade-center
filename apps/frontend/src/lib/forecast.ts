import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);

export interface ForecastPoint {
  dt: number;
  main: { temp: number; temp_min: number; temp_max: number };
  weather: { id: number; icon: string }[];
  wind?: { speed?: number; gust?: number };
}

export interface DailySummary {
  date: string;       // YYYY-MM-DD (local to the response timezone)
  dayShort: string;   // Mon, Tue, Wed, ...
  iconCode: string;
  weatherId?: number;
  windGust?: number;
  windSpeed?: number;
  tempMin: number;
  tempMax: number;
}

export function aggregateForecastByDay(
  list: ForecastPoint[],
  timezoneOffsetSeconds: number,
): DailySummary[] {
  if (list.length === 0) return [];

  const groups = new Map<string, ForecastPoint[]>();
  for (const p of list) {
    const local = dayjs.unix(p.dt + timezoneOffsetSeconds).utc();
    const date = local.format("YYYY-MM-DD");
    const arr = groups.get(date);
    if (arr) arr.push(p);
    else groups.set(date, [p]);
  }

  const sortedDates = [...groups.keys()].sort();

  return sortedDates.slice(0, 5).map((date) => {
    const points = groups.get(date)!;
    const tempMin = Math.min(...points.map((p) => p.main.temp_min));
    const tempMax = Math.max(...points.map((p) => p.main.temp_max));

    let bestPoint: ForecastPoint | undefined = points[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const p of points) {
      const localHour = dayjs.unix(p.dt + timezoneOffsetSeconds).utc().hour();
      const distance = Math.abs(localHour - 12);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestPoint = p;
      }
    }

    const w = bestPoint?.weather[0];
    return {
      date,
      dayShort: dayjs(date).format("ddd"),
      iconCode: w?.icon ?? "",
      weatherId: w?.id,
      windGust: bestPoint?.wind?.gust,
      windSpeed: bestPoint?.wind?.speed,
      tempMin,
      tempMax,
    };
  });
}
