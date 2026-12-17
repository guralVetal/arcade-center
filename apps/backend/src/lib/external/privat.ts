import { call } from "./_axios.js";

export const privat = {
  cash:    () => call<unknown>({ url: "https://api.privatbank.ua/p24api/pubinfo?exchange&coursid=5"  }, "PrivatBank cash"),
  online:  () => call<unknown>({ url: "https://api.privatbank.ua/p24api/pubinfo?exchange&coursid=11" }, "Privat24"),
};
