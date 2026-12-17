import { useCallback } from "react";
import { api } from "../api/endpoints.js";
import { addCurrentExchange } from "../store/slices/exchangeData.js";
import { useAppDispatch } from "../store/hooks.js";
import { unnecessaryData } from "../lib/temp-data.js";

export interface UseCurrentExchangeResult {
  loadCurrentExchangeData: () => void;
}

export const useCurrentExchange = (): UseCurrentExchangeResult => {
  const dispatch = useAppDispatch();
  const loadCurrentExchangeData = useCallback(() => {
    api.exchange
      .current()
      .then((data) => {
        dispatch(
          addCurrentExchange({
            name: "currentExchange",
            data: data.filter((item) => !unnecessaryData.includes(item.cc)),
          })
        );
      })
      .catch((error) => console.error("Помилка:", error));
  }, [dispatch]);

  return { loadCurrentExchangeData };
};
