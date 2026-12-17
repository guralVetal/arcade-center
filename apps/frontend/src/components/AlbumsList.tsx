import { Card } from "antd";
import Album from "./Album.js";
import { useAppSelector } from "../store/hooks.js";

interface AlbumLike {
  id: number | string;
  userId: number | string;
  title: string;
}

const AlbumsList = () => {
  const myAlbums = useAppSelector((state) => state.albums.albums) as unknown as AlbumLike[];

  return (
    <>
      {myAlbums.length > 0 && (
        <Card className="albums-list-contener">
          {myAlbums.map((item) => (
            <Album key={item.id} id={item.id} userId={item.userId} title={item.title} />
          ))}
        </Card>
      )}
    </>
  );
};

export default AlbumsList;
