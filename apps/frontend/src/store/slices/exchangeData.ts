import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

type NamedRecord = Record<string, unknown>;

export interface ExchangeDataState {
  exchangeHistory: NamedRecord;
  exchangeMetalHistory: NamedRecord;
  currentExchange: NamedRecord;
  currentExchangeDepartmentsPB: NamedRecord;
  currentExchangePryvat24: NamedRecord;
}

const initialState: ExchangeDataState = {
  exchangeHistory: {},
  exchangeMetalHistory: {},
  currentExchange: {},
  currentExchangeDepartmentsPB: {},
  currentExchangePryvat24: {},
};

interface NamedDataPayload {
  name: string;
  data: unknown;
}

const exchangeDataSlice = createSlice({
  name: "exchangeData",
  initialState,
  reducers: {
    addExchangeHistory(state, action: PayloadAction<NamedDataPayload>) {
      state.exchangeHistory = {
        ...state.exchangeHistory,
        [action.payload.name]: action.payload.data,
      };
    },
    addExchangeMetalHistory(state, action: PayloadAction<NamedDataPayload>) {
      state.exchangeMetalHistory = {
        ...state.exchangeMetalHistory,
        [action.payload.name]: action.payload.data,
      };
    },
    addCurrentExchange(state, action: PayloadAction<NamedDataPayload>) {
      state.currentExchange = {
        ...state.currentExchange,
        [action.payload.name]: action.payload.data,
      };
    },
    addCurrentExchangeDepartmentsPB(state, action: PayloadAction<NamedDataPayload>) {
      state.currentExchangeDepartmentsPB = {
        ...state.currentExchangeDepartmentsPB,
        [action.payload.name]: action.payload.data,
      };
    },
    addCurrentExchangePryvat24(state, action: PayloadAction<NamedDataPayload>) {
      state.currentExchangePryvat24 = {
        ...state.currentExchangePryvat24,
        [action.payload.name]: action.payload.data,
      };
    },
  },
});

export const {
  addExchangeHistory,
  addExchangeMetalHistory,
  addCurrentExchange,
  addCurrentExchangeDepartmentsPB,
  addCurrentExchangePryvat24,
} = exchangeDataSlice.actions;

export default exchangeDataSlice.reducer;
