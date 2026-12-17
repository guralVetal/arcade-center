import { Tooltip } from "antd";
import { TD_ABILITIES, TD_ABILITY_DEFS, type TdAbility, type TowerDefenseGame } from "@pkg/shared";

/** Special abilities with a radial cooldown indicator; targeted ones enter "aim" mode. */
export const AbilityBar = ({ game, aiming, disabled, onUse }: {
  game: TowerDefenseGame | null;
  aiming: TdAbility | null;
  disabled: boolean;
  onUse: (a: TdAbility) => void;
}) => {
  if (game?.challenge?.noAbilities) {
    return <p className="game-muted td-abilities__off">Здібності вимкнено умовами випробування</p>;
  }
  return (
    <div className="td-abilities" aria-label="Спеціальні здібності">
      {TD_ABILITIES.map((a) => {
        const def = TD_ABILITY_DEFS[a];
        const left = game ? game.abilityCooldownMs(a) : 0;
        const ready = !!game && left === 0 && game.wave > 0;
        const k = left / def.cooldownMs;
        return (
          <Tooltip key={a} title={<><b>{def.nameUk}</b><br />{def.description}<br />Перезарядка {def.cooldownMs / 1000} с</>}>
            <button
              type="button"
              className={`td-ability${ready ? " td-ability--ready" : ""}${aiming === a ? " td-ability--aim" : ""}`}
              style={{ ["--k" as string]: `${Math.round(k * 360)}deg` }}
              disabled={disabled || !ready}
              aria-label={`${def.nameUk}${ready ? "" : left > 0 ? `, перезарядка ${Math.ceil(left / 1000)} с` : ""}`}
              onClick={() => onUse(a)}
            >
              <span aria-hidden>{def.icon}</span>
              {left > 0 && <small>{Math.ceil(left / 1000)}</small>}
              <kbd>{def.key}</kbd>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
};
