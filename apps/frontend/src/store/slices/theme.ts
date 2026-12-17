import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type ThemeName = "light" | "dark";

export interface ThemeState {
  theme: ThemeName;
}

const initialState: ThemeState = {
  theme: "dark",
};

const themeSlice = createSlice({
  name: "theme",
  initialState,
  reducers: {
    changeTheme(state, action: PayloadAction<ThemeName>) {
      state.theme = action.payload;
    },
  },
});

export const { changeTheme } = themeSlice.actions;

export default themeSlice.reducer;
