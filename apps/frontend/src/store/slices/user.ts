import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type UserInfo = Record<string, unknown>;

export interface UserState {
  info: UserInfo;
  loadingUser: boolean;
  error: unknown;
}

const initialState: UserState = {
  info: {},
  loadingUser: true,
  error: null,
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUser: (state, action: PayloadAction<{ info: UserInfo }>) => {
      state.info = action.payload.info;
      state.loadingUser = false;
    },
    mergeUser: (state, action: PayloadAction<UserInfo>) => {
      state.info = { ...state.info, ...action.payload };
    },
    clearUser: () => initialState,
    errorUser: (state, action: PayloadAction<unknown>) => {
      state.loadingUser = false;
      state.error = action.payload;
    },
  },
});

export const { setUser, mergeUser, clearUser, errorUser } = userSlice.actions;

export default userSlice.reducer;
