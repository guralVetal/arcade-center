import { DownOutlined, LeftOutlined, RightOutlined, UpOutlined } from "@ant-design/icons";
import type { SnakeDirection } from "@pkg/shared";
import { PadButton } from "../common/PadButton.js";

/** D-pad for touch screens (swipes on the board work too). */
export const SnakeControls = ({ onTurn, disabled }: { onTurn: (d: SnakeDirection) => void; disabled: boolean }) => (
  <div className={`game-pad snake-pad${disabled ? " game-pad--disabled" : ""}`} aria-label="Сенсорне керування">
    <PadButton className="snake-pad__up" label="Вгору" icon={<UpOutlined />} onAction={() => onTurn("up")} />
    <PadButton className="snake-pad__left" label="Ліворуч" icon={<LeftOutlined />} onAction={() => onTurn("left")} />
    <PadButton className="snake-pad__down" label="Вниз" icon={<DownOutlined />} onAction={() => onTurn("down")} />
    <PadButton className="snake-pad__right" label="Праворуч" icon={<RightOutlined />} onAction={() => onTurn("right")} />
  </div>
);
