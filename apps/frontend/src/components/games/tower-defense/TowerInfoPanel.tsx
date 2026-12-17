import { Button, Segmented } from "antd";
import { ArrowUpOutlined, CloseOutlined, DollarOutlined } from "@ant-design/icons";
import {
  TD_MAX_TOWER_LEVEL,
  TD_TARGETING,
  TD_TARGETING_LABELS,
  TD_TOWERS,
  tdSellValue,
  tdUpgradeCost,
  type TdTargeting,
  type TdTower,
  type TdTowerLevel,
} from "@pkg/shared";

const fmt = (n: number) => Math.round(n).toLocaleString("uk-UA");

/** Stats of a built tower with Upgrade / Sell and the targeting rule. */
export const TowerInfoPanel = ({
  tower, gold, canSell, disabled, onUpgrade, onSell, onTargeting, onClose,
}: {
  tower: TdTower;
  gold: number;
  canSell: boolean;
  disabled: boolean;
  onUpgrade: () => void;
  onSell: () => void;
  onTargeting: (t: TdTargeting) => void;
  onClose: () => void;
}) => {
  const def = TD_TOWERS[tower.type];
  const cur = def.levels[tower.level - 1]!;
  const levels: readonly TdTowerLevel[] = def.levels;
  const next = tower.level < TD_MAX_TOWER_LEVEL ? levels[tower.level]! : null;
  const cost = tdUpgradeCost(tower.type, tower.level);
  const delta = (a: number, b: number | undefined) => (b !== undefined && b !== a ? <em>→ {fmt(b)}</em> : null);
  return (
    <div className="td-info" style={{ ["--c" as string]: def.color }} aria-label={`Вежа ${def.nameUk}`}>
      <div className="td-info__head">
        <span className="td-info__icon" aria-hidden>{def.icon}</span>
        <div>
          <b>{def.nameUk}</b>
          <small>{def.name} · рівень {tower.level}/{TD_MAX_TOWER_LEVEL}</small>
        </div>
        <Button type="text" size="small" aria-label="Закрити" icon={<CloseOutlined />} onClick={onClose} />
      </div>
      <dl className="td-info__stats">
        <div><dt>Шкода</dt><dd>{fmt(cur.damage)} {delta(cur.damage, next?.damage)}</dd></div>
        <div><dt>Радіус</dt><dd>{cur.range} {delta(cur.range, next?.range)}</dd></div>
        <div><dt>Атака</dt><dd>{(cur.interval / 1000).toFixed(2)} с {next && next.interval !== cur.interval && <em>→ {(next.interval / 1000).toFixed(2)} с</em>}</dd></div>
        <div><dt>Ціль</dt><dd>{def.air ? "земля + повітря" : "лише земля"}</dd></div>
        <div><dt>Знищено</dt><dd>{tower.kills}</dd></div>
        <div><dt>Шкоди завдано</dt><dd>{fmt(tower.damageDealt)}</dd></div>
      </dl>
      <p className="td-info__perk">{cur.perk}{next && <><br /><span>Далі: {next.perk}</span></>}</p>
      <div className="game-setting">
        <span>Пріоритет цілі</span>
        <Segmented
          block size="small" disabled={disabled} value={tower.targeting}
          options={TD_TARGETING.map((t) => ({ value: t, label: TD_TARGETING_LABELS[t] }))}
          onChange={(v) => onTargeting(v as TdTargeting)}
        />
      </div>
      <div className="td-info__buttons">
        <Button
          type="primary" icon={<ArrowUpOutlined />} disabled={disabled || cost === null || gold < cost} onClick={onUpgrade}
          aria-label={cost === null ? "Максимальний рівень" : `Upgrade за ${cost} золота`}
        >
          {cost === null ? "Макс. рівень" : <>Upgrade · 🪙 {cost}</>}
        </Button>
        <Button danger icon={<DollarOutlined />} disabled={disabled || !canSell} onClick={onSell} aria-label={`Sell за ${tdSellValue(tower.spent)} золота`}>
          Sell · +{tdSellValue(tower.spent)}
        </Button>
      </div>
      <small className="game-muted">U — покращити · S — продати · Esc — закрити</small>
    </div>
  );
};
