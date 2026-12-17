import { Tooltip } from "antd";
import { TD_TOWERS, TD_TOWER_TYPES, type TdTowerType, type TowerDefenseGame } from "@pkg/shared";

/** The build menu: icon, name, cost, short description; unaffordable / forbidden towers are dimmed. */
export const TowerShop = ({ game, gold, selected, disabled, onSelect }: {
  game: TowerDefenseGame | null;
  gold: number;
  selected: TdTowerType | null;
  disabled: boolean;
  onSelect: (t: TdTowerType | null) => void;
}) => (
  <div className="td-shop" role="radiogroup" aria-label="Вежі">
    {TD_TOWER_TYPES.map((type) => {
      const def = TD_TOWERS[type];
      const cost = def.levels[0].cost;
      const allowed = game?.towerAllowed(type) ?? true;
      const affordable = gold >= cost;
      const on = selected === type;
      const l1 = def.levels[0];
      return (
        <Tooltip
          key={type}
          placement="left"
          title={(
            <div className="td-tip">
              <b>{def.name} — {def.nameUk}</b>
              <p>{def.description}</p>
              <span>Шкода {l1.damage} · Радіус {l1.range} · Атака {l1.interval / 1000} с{def.air ? " · ППО" : " · лише наземні"}</span>
            </div>
          )}
        >
          <button
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${def.nameUk}, ${cost} золота`}
            disabled={disabled || !allowed}
            className={`td-shop__item${on ? " td-shop__item--on" : ""}${affordable ? "" : " td-shop__item--poor"}`}
            style={{ ["--c" as string]: def.color }}
            onClick={() => onSelect(on ? null : type)}
          >
            <span className="td-shop__icon" aria-hidden>{def.icon}</span>
            <span className="td-shop__name">{def.nameUk}</span>
            <span className="td-shop__cost">🪙 {cost}</span>
            <span className="td-shop__desc">{def.air ? "земля + повітря" : "лише земля"}</span>
            <kbd className="td-shop__key">{def.key}</kbd>
          </button>
        </Tooltip>
      );
    })}
  </div>
);
