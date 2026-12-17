import { Button, Card, Tag } from "antd";
import { PlayCircleOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import TopPanel from "../../components/TopPanel.js";
import { GamesNav } from "../../components/games/GamesNav.js";
import { gamesCatalog } from "../../games/registry.js";

export const GamesCatalogPage = () => {
  const navigate = useNavigate();
  return (
    <div className="games-page">
      <TopPanel />
      <header className="games-header">
        <div>
          <h1>Ігри</h1>
          <p className="games-subtitle">
            Невеликі ігри для перерви. Результати зберігаються у вашому профілі, а найкращі потрапляють до загального рейтингу.
          </p>
        </div>
        <GamesNav />
      </header>

      <div className="games-grid">
        {gamesCatalog.map((game) => {
          const available = game.status === "available" && game.path;
          return (
            <Card
              key={game.code}
              className={`game-card ${available ? "" : "game-card--soon"}`}
              cover={<div className="game-card__art">{game.illustration}</div>}
              hoverable={!!available}
              onClick={available ? () => navigate(game.path!) : undefined}
            >
              <div className="game-card__head">
                <h3>{game.title}</h3>
                {available ? <Tag color="green">Доступна</Tag> : <Tag>Незабаром</Tag>}
              </div>
              <p className="game-card__desc">{game.description}</p>
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                disabled={!available}
                block
                onClick={(e) => { e.stopPropagation(); if (available) navigate(game.path!); }}
              >
                Грати
              </Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
