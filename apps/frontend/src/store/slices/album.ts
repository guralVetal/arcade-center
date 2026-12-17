import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface Album {
  id: number | string;
  [key: string]: unknown;
}

export interface AlbumState {
  albums: Album[];
}

const initialState: AlbumState = {
  albums: [],
};

const albumSlice = createSlice({
  name: "albums",
  initialState,
  reducers: {
    addAlbums(state, action: PayloadAction<{ albums: Album[] }>) {
      state.albums = action.payload.albums;
    },
    removeAlbum(state, action: PayloadAction<{ id: number | string }>) {
      state.albums = state.albums.filter((album) => album.id !== action.payload.id);
    },
  },
});

export const { removeAlbum, addAlbums } = albumSlice.actions;

export default albumSlice.reducer;
