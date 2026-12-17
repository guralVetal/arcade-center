import {
  DownOutlined,
  LeftOutlined,
  RedoOutlined,
  RightOutlined,
  UndoOutlined,
  VerticalAlignBottomOutlined,
} from "@ant-design/icons";
import type { CubeLinesAction } from "@pkg/shared";
import { PadButton } from "../common/PadButton.js";

export const TouchControls = ({ onAction, disabled }: { onAction: (a: CubeLinesAction) => void; disabled: boolean }) => (
  <div className={`game-pad${disabled ? " game-pad--disabled" : ""}`} aria-label="Сенсорне керування">
    <PadButton label="Обернути проти годинникової" icon={<UndoOutlined />} onAction={() => onAction("ccw")} />
    <PadButton label="Обернути за годинниковою" icon={<RedoOutlined />} onAction={() => onAction("cw")} />
    <PadButton label="Миттєве падіння" icon={<VerticalAlignBottomOutlined />} onAction={() => onAction("hard")} />
    <PadButton label="Ліворуч" icon={<LeftOutlined />} repeat onAction={() => onAction("left")} />
    <PadButton label="Вниз" icon={<DownOutlined />} repeat onAction={() => onAction("soft")} />
    <PadButton label="Праворуч" icon={<RightOutlined />} repeat onAction={() => onAction("right")} />
  </div>
);
