import { Avatar, Card, Space } from "antd";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";
import { removeAlbum } from "../store/slices/album.js";

interface AlbumProps {
  id: number | string;
  userId: number | string;
  title: string;
}

const Album = ({ id, userId, title }: AlbumProps) => {
  const dispatch = useAppDispatch();
  const theme = useAppSelector((state) => state.theme.theme);

  return (
    <div className="album">
      <Space direction="horizontal" size={16}>
        <Card
          className={theme === "dark" ? "dark-theme" : "light-theme"}
          size="small"
          title={title}
          extra={
            <span className="delete" onClick={() => dispatch(removeAlbum({ id }))}>
              &times;
            </span>
          }
        >
          <div className="my-carts-body">
            <Avatar src={`https://api.dicebear.com/7.x/miniavs/svg?seed=${userId}`} />
            <p>Id: {id}</p>
            <p>userId: {userId}</p>
          </div>
        </Card>
      </Space>
    </div>
  );
};

export default Album;
