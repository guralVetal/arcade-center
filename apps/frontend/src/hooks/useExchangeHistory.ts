import { useCallback } from "react";
import { api } from "../api/endpoints.js";
import {
  addExchangeHistory,
  addExchangeMetalHistory,
} from "../store/slices/exchangeData.js";
import { useAppDispatch } from "../store/hooks.js";

export interface LoadExchangeHistoryArgs {
  startDate: string;
  endDate: string;
  valCode: string;
  type: "valute" | "metal" | string;
}

export interface UseExchangeHistoryResult {
  loadExchangeHistoryData: (args: LoadExchangeHistoryArgs) => void;
}

export const useExchangeHistory = (): UseExchangeHistoryResult => {
  const dispatch = useAppDispatch();

  const loadExchangeHistoryData = useCallback(
    ({ startDate, endDate, valCode, type }: LoadExchangeHistoryArgs) => {
      api.exchange
        .history({ start: startDate, end: endDate, valcode: valCode })
        .then((data) => {
          if (type === "valute") {
            dispatch(addExchangeHistory({ name: valCode, data }));
          } else {
            dispatch(addExchangeMetalHistory({ name: valCode, data }));
          }
        })
        .catch((error) => console.error("Помилка:", error));
    },
    [dispatch]
  );

  return { loadExchangeHistoryData };
};
