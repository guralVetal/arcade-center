import { configureStore } from "@reduxjs/toolkit";
import albumReducer from "./slices/album.js";
import exchangeDataReducer from "./slices/exchangeData.js";
import profileReducer from "./slices/profile.js";
import themeReducer from "./slices/theme.js";
import todoReducer from "./slices/todo.js";
import userReducer from "./slices/user.js";
import weatherDataReducer from "./slices/weatherData.js";

export const store = configureStore({
  reducer: {
    todos: todoReducer,
    albums: albumReducer,
    theme: themeReducer,
    weatherData: weatherDataReducer,
    exchange: exchangeDataReducer,
    profile: profileReducer,
    user: userReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
