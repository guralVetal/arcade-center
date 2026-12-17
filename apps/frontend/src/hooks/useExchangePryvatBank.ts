import { useCallback } from "react";
import { api } from "../api/endpoints.js";
import {
  addCurrentExchangeDepartmentsPB,
  addCurrentExchangePryvat24,
} from "../store/slices/exchangeData.js";
import { useAppDispatch } from "../store/hooks.js";

export type PryvatBankSource = "pryvat24" | "pryvatbank";

export interface LoadCurrentExchangePBArgs {
  type: PryvatBankSource;
}

export interface UseExchangePryvatBankResult {
  loadCurrentExchangePBData: (args: LoadCurrentExchangePBArgs) => void;
}

export const useExchangePryvatBank = (): UseExchangePryvatBankResult => {
  const dispatch = useAppDispatch();
  const loadCurrentExchangePBData = useCallback(
    ({ type }: LoadCurrentExchangePBArgs) => {
      const fetcher = type === "pryvat24" ? api.exchange.pryvat24 : api.exchange.pryvatbank;
      fetcher()
        .then((data) => {
          if (type === "pryvat24") {
            dispatch(addCurrentExchangePryvat24({ name: "pryvat24", data }));
          } else {
            dispatch(addCurrentExchangeDepartmentsPB({ name: "departmentsPB", data }));
          }
        })
        .catch((error) => console.error("Помилка:", error));
    },
    [dispatch]
  );

  return { loadCurrentExchangePBData };
};
