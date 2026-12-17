import { useCallback, useEffect } from "react";
import { apiClient } from "../api/client.js";
import { addAlbums, type Album } from "../store/slices/album.js";
import AlbumsList from "../components/AlbumsList.js";
import TopPanel from "../components/TopPanel.js";
import { useAppDispatch } from "../store/hooks.js";

export const ChartsPage = () => {
  const dispatch = useAppDispatch();
  const url = "https://jsonplaceholder.typicode.com/albums";

  const loadAlbumsList = useCallback(
    async (target: string) => {
      try {
        const response = await apiClient.get<Album[]>(target);
        dispatch(addAlbums({ albums: response.data }));
      } catch (e) {
        console.error("НЕ вдалося завантажити список альбомів", e);
      }
    },
    [dispatch]
  );

  const addAlbum = () => {
    void loadAlbumsList(url);
  };

  useEffect(() => {
    void loadAlbumsList(url);
  }, [loadAlbumsList, url]);

  return (
    <>
      <TopPanel />
      <div className="dashboard-refresh-button">
        <h1>Альбоми</h1>
        <span className="button-refresh" onClick={addAlbum}>
          &#128260;
        </span>
      </div>
      <AlbumsList />
    </>
  );
};
