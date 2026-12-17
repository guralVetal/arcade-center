import { Select } from "antd";
import { useSearchParams } from "react-router-dom";
import type { GameCode } from "@pkg/shared";
import { rankedGames } from "../../games/registry.js";

/** Selected game for statistics/leaderboard pages, kept in `?game=` so links are shareable. */
export const useSelectedGame = (): [GameCode, (code: GameCode) => void] => {
  const [params, setParams] = useSearchParams();
  const requested = params.get("game");
  const game = rankedGames.find((g) => g.serverCode === requested) ?? rankedGames[0]!;
  const select = (code: GameCode) => setParams((p) => { p.set("game", code); return p; }, { replace: true });
  return [game.serverCode, select];
};

export const GamePicker = ({ value, onChange }: { value: GameCode; onChange: (c: GameCode) => void }) => (
  <Select<GameCode>
    className="game-picker"
    value={value}
    onChange={onChange}
    options={rankedGames.map((g) => ({ value: g.serverCode, label: g.title }))}
    // With a single game the picker is informative only.
    disabled={rankedGames.length < 2}
  />
);

export const gameTitle = (code: GameCode) => rankedGames.find((g) => g.serverCode === code)?.title ?? code;
