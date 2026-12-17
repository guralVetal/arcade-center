import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface ProfileInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface ProfileState {
  profile: ProfileInfo | null;
  isAuth: boolean;
  isLoading: boolean;
}

const initialState: ProfileState = {
  profile: null,
  isAuth: false,
  isLoading: true,
};

const profileSlice = createSlice({
  name: "profile",
  initialState,
  reducers: {
    setProfile: (state, action: PayloadAction<ProfileInfo>) => {
      state.profile = {
        uid: action.payload.uid,
        email: action.payload.email,
        displayName: action.payload.displayName,
        photoURL: action.payload.photoURL,
      };
      state.isAuth = true;
      state.isLoading = false;
    },
    clearProfile: (state) => {
      state.profile = null;
      state.isAuth = false;
      state.isLoading = false;
    },
  },
});

export const { setProfile, clearProfile } = profileSlice.actions;

export default profileSlice.reducer;
