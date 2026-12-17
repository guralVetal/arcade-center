import type { ReactNode } from "react";
import { Button, Segmented } from "antd";
import { AppstoreOutlined, CaretRightOutlined, HomeOutlined, LockOutlined, ReloadOutlined, TrophyOutlined } from "@ant-design/icons";
import {
  TD_BOSSES,
  TD_CHALLENGES,
  TD_CLASSIC_WAVES,
  TD_DIFFICULTIES,
  TD_DIFFICULTY,
  TD_MAPS,
  TD_MODES,
  TD_MODE_INFO,
  tdChallenge,
  tdMap,
  type ActiveGameSession,
  type TdBossKind,
  type TdDifficulty,
  type TdMode,
  type TowerDefenseStats,
} from "@pkg/shared";
import { SaveInfo } from "../common/GameUi.js";
import type { SaveState } from "../common/useGameSession.js";
import { formatDuration } from "../../../lib/format-duration.js";
import type { TdOptions } from "./useTowerDefense.js";

const fmt = (n: number) => Math.round(n).toLocaleString("uk-UA");

/** Mode, difficulty, map and challenge pickers (locked while a game is on). */
export const TdSetup = ({ options, locked, onChange }: {
  options: TdOptions; locked: boolean; onChange: (o: Partial<TdOptions>) => void;
}) => {
  const diff = TD_DIFFICULTY[options.difficulty];
  return (
    <>
      <div className="game-setting">
        <span>Режим</span>
        <Segmented
          block value={options.mode} disabled={locked}
          options={TD_MODES.map((m) => ({ value: m, label: TD_MODE_INFO[m].title }))}
          onChange={(v) => onChange({ mode: v as TdMode, ...(v === "challenge" && !options.challengeId ? { challengeId: TD_CHALLENGES[0]!.id } : {}) })}
        />
        <small className="game-muted">{TD_MODE_INFO[options.mode].description}</small>
      </div>
      {options.mode === "challenge" && (
        <div className="game-setting">
          <span>Випробування</span>
          <div className="td-challenges" role="radiogroup" aria-label="Випробування">
            {TD_CHALLENGES.map((c) => (
              <button
                key={c.id} type="button" role="radio" aria-checked={options.challengeId === c.id} disabled={locked}
                className={`td-challenge${options.challengeId === c.id ? " td-challenge--on" : ""}`}
                onClick={() => onChange({ challengeId: c.id })}
              >
                <span aria-hidden>{c.icon}</span>
                <b>{c.title}</b>
                <small>{c.description}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="game-setting">
        <span>Складність</span>
        <Segmented
          block value={options.difficulty} disabled={locked}
          options={TD_DIFFICULTIES.map((d) => ({ value: d, label: TD_DIFFICULTY[d].title }))}
          onChange={(v) => onChange({ difficulty: v as TdDifficulty })}
        />
        <small className="game-muted">
          {diff.titleUk}: {diff.lives} життів бази · {diff.gold} золота · здоров'я ворогів ×{diff.enemyHp} · нагорода ×{diff.reward}
        </small>
      </div>
      <div className="game-setting">
        <span>Карта</span>
        <div className="td-maps" role="radiogroup" aria-label="Карта">
          {TD_MAPS.map((m) => (
            <button
              key={m.id} type="button" role="radio" aria-checked={options.mapId === m.id} disabled={locked || !m.available}
              className={`td-map${options.mapId === m.id ? " td-map--on" : ""}${m.available ? "" : " td-map--soon"}`}
              title={m.available ? m.description : "Незабаром"}
              onClick={() => onChange({ mapId: m.id })}
            >
              <span aria-hidden>{m.available ? m.theme.emoji : <LockOutlined />}</span>
              <b>{m.nameUk}</b>
              {!m.available && <small>Скоро</small>}
            </button>
          ))}
        </div>
      </div>
    </>
  );
};

export const TD_RULES = [
  "Вороги йдуть дорогою від воріт до замку. Кожен, хто дійде, забирає життя бази.",
  "Обирайте вежу (1–6) і клацайте на вільну клітинку — зелене підсвічування означає, що місце дозволене.",
  "Клацніть на вежу, щоб покращити (до 3 рівня), змінити пріоритет цілі чи продати (60% вартості).",
  "Літаючих бачать лише вежі з ППО (Лучник, Крижана, Лазерна, Електрична). Броньованих краще бити лазером і блискавкою.",
  "Space — наступна хвиля. Викликати хвилю раніше = бонус золота. Кожна 5-та хвиля з 10-ї — бос.",
  "Здібності Q W E R: Вогняна бомба, Заморожування, Авіаудар, Золотий бонус.",
];

export const StartScreen = ({
  setup, best, starting, saved, onPlay, onContinue, onDiscard,
}: {
  setup: ReactNode;
  best: number | null;
  starting: boolean;
  saved: ActiveGameSession | null;
  onPlay: () => void;
  onContinue: () => void;
  onDiscard: () => void;
}) => (
  <div className="game-screen game-screen--wide td-screen">
    <h2 className="td-title">🏰 Захист вежі</h2>
    <p className="game-muted">Побудуй оборону, зупини хвилі ворогів і захисти свою базу!</p>
    {saved ? (
      <div className="td-saved">
        <p><b>У вас є незавершена партія</b></p>
        <p className="game-muted">
          {TD_MODE_INFO[(saved.settings.mode as TdMode) ?? "classic"]?.title ?? "Classic"}
          {" · "}{TD_DIFFICULTY[(saved.settings.difficulty as TdDifficulty) ?? "normal"]?.title}
          {" · "}хвиля {Number(saved.progress?.summary.wave ?? 0)}
          {" · "}❤️ {Number(saved.progress?.summary.lives ?? 0)}
          {" · "}🪙 {fmt(Number(saved.progress?.summary.gold ?? 0))}
          {" · "}рахунок {fmt(Number(saved.progress?.summary.score ?? 0))}
        </p>
        <div className="td-buttons">
          <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onContinue}>Продовжити гру</Button>
          <Button onClick={onDiscard}>Почати нову</Button>
        </div>
      </div>
    ) : (
      <>
        <p className="game-muted">Особистий рекорд: <b>{best === null ? "…" : fmt(best)}</b></p>
        {setup}
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={starting} onClick={onPlay}>Грати</Button>
      </>
    )}
    <details className="td-details">
      <summary>Як грати</summary>
      <ul>{TD_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
    <p className="game-screen__hint">Enter — грати · 1–6 — вежі · Space — хвиля · P / Esc — пауза</p>
  </div>
);

export const PauseScreen = ({ sound, autosave, onResume, onRestart, onMenu }: {
  sound: ReactNode; autosave: string; onResume: () => void; onRestart: () => void; onMenu: () => void;
}) => (
  <div className="game-screen game-screen--wide td-screen">
    <h2>Пауза</h2>
    <p className="game-muted">Гру зупинено повністю · {autosave}</p>
    <div className="td-buttons">
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onResume} autoFocus>Продовжити</Button>
      <Button icon={<ReloadOutlined />} onClick={onRestart}>Restart</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Головне меню</Button>
    </div>
    {sound}
    <p className="game-screen__hint">P або Esc — продовжити · незавершена гра зберігається на сервері</p>
  </div>
);

/** Classic: wave 30 cleared — finish with the victory or keep going into endless waves. */
export const VictoryChoice = ({ stats, onContinue, onFinish }: { stats: TowerDefenseStats; onContinue: () => void; onFinish: () => void }) => (
  <div className="game-screen game-screen--wide td-screen td-victory">
    <div className="game-record"><TrophyOutlined /> Перемога!</div>
    <p>Усі {TD_CLASSIC_WAVES} хвиль відбито. База вистояла: ❤️ {stats.baseHealthRemaining}</p>
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Можна завершити партію з перемогою або продовжити в нескінченному режимі — перемога вже зарахована.</p>
    <div className="td-buttons">
      <Button type="primary" size="large" onClick={onFinish}>Завершити з перемогою</Button>
      <Button size="large" onClick={onContinue}>Продовжити ♾️</Button>
    </div>
  </div>
);

const Summary = ({ stats }: { stats: TowerDefenseStats }) => (
  <dl className="snake-summary td-summary">
    <div><dt>Режим</dt><dd>{TD_MODE_INFO[stats.mode].title}{stats.challengeId ? ` · ${tdChallenge(stats.challengeId)?.title ?? ""}` : ""}</dd></div>
    <div><dt>Складність · карта</dt><dd>{TD_DIFFICULTY[stats.difficulty].title} · {tdMap(stats.mapId).nameUk}</dd></div>
    <div><dt>Пройдено хвиль</dt><dd>{stats.wavesCompleted}</dd></div>
    <div><dt>Знищено ворогів</dt><dd>{fmt(stats.enemiesKilled)}</dd></div>
    <div><dt>Знищено босів</dt><dd>{stats.bossesKilled}</dd></div>
    <div><dt>Пропущено ворогів</dt><dd>{stats.enemiesEscaped}</dd></div>
    <div><dt>Життя бази</dt><dd>{stats.baseHealthRemaining}</dd></div>
    <div><dt>Веж побудовано / покращень</dt><dd>{stats.towersBuilt} / {stats.towersUpgraded}</dd></div>
    <div><dt>Продано веж</dt><dd>{stats.towersSold}</dd></div>
    <div><dt>Золото: зароблено / витрачено</dt><dd>{fmt(stats.goldEarned)} / {fmt(stats.goldSpent)}</dd></div>
    <div><dt>Ідеальних хвиль (серія)</dt><dd>{stats.perfectWaves} ({stats.maxPerfectStreak})</dd></div>
    <div><dt>Час гри</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
  </dl>
);

export const GameOverScreen = ({
  stats, best, isNewRecord, save, onRetrySave, onPlayAgain, onMenu, onGames,
}: {
  stats: TowerDefenseStats;
  best: number;
  isNewRecord: boolean;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
  onGames: () => void;
}) => (
  <div className={`game-screen game-screen--wide td-screen${stats.victory ? " td-victory" : " td-defeat"}`}>
    {stats.victory ? (
      <h2>🏆 {stats.challengeCompleted ? "Випробування виконано!" : "Перемога!"}</h2>
    ) : (
      <h2>{stats.endReason === "lives" ? "💥 Базу зруйновано" : "Гру завершено"}</h2>
    )}
    {isNewRecord && <div className="game-record"><TrophyOutlined /> Новий рекорд!</div>}
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(best, stats.score))}{isNewRecord ? "" : " · рекорд не побито"}</p>
    <Summary stats={stats} />
    <SaveInfo save={save} onRetry={onRetrySave} />
    <div className="td-buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={onPlayAgain}>Грати знову</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Головне меню</Button>
      <Button icon={<AppstoreOutlined />} onClick={onGames}>Ігри</Button>
    </div>
    <p className="game-screen__hint">R або Enter — нова гра</p>
  </div>
);

export type TdBannerData =
  | { kind: "wave"; wave: number; gold: number; perfect: boolean }
  | { kind: "boss"; boss: TdBossKind; wave: number }
  | { kind: "start"; wave: number; label: string };

/** Short non-blocking messages: wave started / completed, boss warning. */
export const TdBanner = ({ banner }: { banner: TdBannerData }) => {
  if (banner.kind === "boss") {
    const b = TD_BOSSES[banner.boss];
    return (
      <div className="td-banner td-banner--boss" role="alert">
        <b>⚠️ Бос наближається!</b>
        <span>{b.nameUk} — {b.ability}</span>
      </div>
    );
  }
  if (banner.kind === "wave") {
    return (
      <div className="td-banner td-banner--clear" role="status">
        <b>Хвилю {banner.wave} пройдено!</b>
        <span>+{banner.gold} золота{banner.perfect ? " · ідеальна оборона 💎" : ""}</span>
      </div>
    );
  }
  return (
    <div className="td-banner" role="status">
      <b>Хвиля {banner.wave}</b>
      <span>{banner.label}</span>
    </div>
  );
};
