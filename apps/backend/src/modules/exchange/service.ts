import { nbu } from "../../lib/external/nbu.js";
import { privat } from "../../lib/external/privat.js";

export const exchangeService = {
  history: (start: string, end: string, valcode: string) => nbu.history(start, end, valcode),
  current: () => nbu.current(),
  pryvat24: () => privat.online(),
  pryvatbank: () => privat.cash(),
};
