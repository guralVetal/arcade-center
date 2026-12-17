import type { ReactNode } from "react";
import { Button, Segmented, Slider, Switch } from "antd";
import { AppstoreOutlined, CaretRightOutlined, HomeOutlined, LockOutlined, ReloadOutlined, TrophyOutlined } from "@ant-design/icons";
import {
  PB_MODES,
  PB_MODE_CODES,
  PB_TABLES,
  pbTable,
  pbTableUnlocked,
  type PbMode,
  type PinballStats,
} from "@pkg/shared";
import { SaveInfo } from "../common/GameUi.js";
import type { SaveState } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";
import { formatDuration } from "../../../lib/format-duration.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

/** Effects / music on-off switches and volume sliders. */
export const SoundSettingsPanel = ({ sound, onChange }: { sound: SoundSettings; onChange: (s: SoundSettings) => void }) => (
  <div className="pb-sound">
    <div className="game-setting game-setting--row">
      <span>Sound Effects</span>
      <Switch aria-label="Sound Effects" checked={sound.sfxOn} onChange={(on) => onChange({ ...sound, sfxOn: on })} />
    </div>
    <div className="game-setting">
      <span>Effects Volume</span>
      <Slider aria-label="Effects Volume" min={0} max={100} value={Math.round(sound.sfxVolume * 100)} disabled={!sound.sfxOn}
        onChange={(v) => onChange({ ...sound, sfxVolume: v / 100 })} />
    </div>
    <div className="game-setting game-setting--row">
      <span>Background Music</span>
      <Switch aria-label="Background Music" checked={sound.musicOn} onChange={(on) => onChange({ ...sound, musicOn: on })} />
    </div>
    <div className="game-setting">
      <span>Music Volume</span>
      <Slider aria-label="Music Volume" min={0} max={100} value={Math.round(sound.musicVolume * 100)} disabled={!sound.musicOn}
        onChange={(v) => onChange({ ...sound, musicVolume: v / 100 })} />
    </div>
  </div>
);

/** Table + mode pickers (locked while a game is on). Locked tables show the level they need. */
export const GameSetup = ({
  table, mode, locked, playerLevel, onTable, onMode,
}: {
  table: number; mode: PbMode; locked: boolean; playerLevel: number | null;
  onTable: (t: number) => void; onMode: (m: PbMode) => void;
}) => (
  <>
    <div className="game-setting">
      <span>Ігровий стіл</span>
      <div className="pb-tables" role="radiogroup" aria-label="Ігровий стіл">
        {PB_TABLES.map((t) => {
          const open = pbTableUnlocked(t, playerLevel ?? 1);
          return (
            <button
              key={t.id} type="button" role="radio" aria-checked={t.id === table} disabled={locked || !open}
              className={`pb-table-card${t.id === table ? " pb-table-card--on" : ""}${open ? "" : " pb-table-card--locked"}`}
              style={{ ["--c" as string]: t.theme.wall, ["--bg" as string]: t.theme.bg2 }}
              title={open ? t.description : `Відкривається на рівні гравця ${t.unlockLevel}`}
              onClick={() => onTable(t.id)}
            >
              <span className="pb-table-card__emoji" aria-hidden>{open ? t.theme.emoji : <LockOutlined />}</span>
              <span className="pb-table-card__name">{t.name}</span>
              {!open && <small>Рівень {t.unlockLevel}</small>}
            </button>
          );
        })}
      </div>
      <small className="game-muted">{pbTable(table).description}</small>
    </div>
    <div className="game-setting">
      <span>Режим гри</span>
      <Segmented
        block value={mode} disabled={locked}
        options={PB_MODE_CODES.map((m) => ({ value: m, label: PB_MODES[m].title }))}
        onChange={(v) => onMode(v as PbMode)}
      />
      <small className="game-muted">{PB_MODES[mode].description}</small>
    </div>
  </>
);

export const PB_RULES_TEXT = [
  "Утримуйте пуск (Space / ↓), щоб натягнути пружину, і відпустіть — чим довше, тим сильніший запуск.",
  "Фліпери: ← → (A D, Z X). Не дайте кульці впасти між фліперами чи в бічні канали.",
  "Бампери, мішені, рампи й доріжки дають очки; дії поспіль без паузи 3 с — Combo до ×5.",
  "Виконуйте місії столу: бонусні очки, Bonus ×, Frenzy та додаткові кульки.",
];

export const MainMenu = ({
  setup, sound, best, starting, onPlay,
}: { setup: ReactNode; sound: ReactNode; best: number | null; starting: boolean; onPlay: () => void }) => (
  <div className="game-screen game-screen--wide pb-screen">
    <h2 className="pb-title">🕹️ Pinball</h2>
    <p className="game-muted pb-subtitle">Arcade Pinball</p>
    <p className="game-muted pb-record">Особистий рекорд: <b>{best === null ? "…" : fmt(best)}</b></p>
    {setup}
    <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={starting} onClick={onPlay}>Play</Button>
    <details className="pb-details">
      <summary>Правила гри</summary>
      <ul className="pb-rules">{PB_RULES_TEXT.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
    <details className="pb-details">
      <summary>Налаштування звуку</summary>
      {sound}
    </details>
    <p className="game-screen__hint">Enter — грати · ← → — фліпери · Space — пуск · P — пауза</p>
  </div>
);

export const PauseMenu = ({
  sound, onResume, onRestart, onMenu,
}: { sound: ReactNode; onResume: () => void; onRestart: () => void; onMenu: () => void }) => (
  <div className="game-screen game-screen--wide pb-screen">
    <h2>Пауза</h2>
    <div className="pb-buttons">
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onResume}>Continue</Button>
      <Button icon={<ReloadOutlined />} onClick={onRestart}>Restart</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
    </div>
    {sound}
    <p className="game-screen__hint">P або Esc — продовжити · вихід у меню скасовує незавершену гру</p>
  </div>
);

/** Shown while the next ball waits (Classic / Mission Mode). */
export const BallLostScreen = ({ balls, onContinue }: { balls: number; onContinue: () => void }) => (
  <div className="game-screen pb-screen pb-ball-lost">
    <h2>Ball Lost</h2>
    <div className="pb-ball-lost__balls" aria-label={`Залишилось кульок: ${balls}`}>
      {Array.from({ length: Math.min(balls, 6) }, (_, i) => <i key={i} className="pb-ball-dot pb-ball-dot--big" />)}
    </div>
    <p className="game-muted">Залишилось кульок: <b>{balls}</b></p>
    <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onContinue} autoFocus>Continue</Button>
    <p className="game-screen__hint">Space — продовжити</p>
  </div>
);

const Summary = ({ stats }: { stats: PinballStats }) => (
  <dl className="snake-summary pb-summary">
    <div><dt>Стіл</dt><dd>{pbTable(stats.table).name}</dd></div>
    <div><dt>Режим</dt><dd>{PB_MODES[stats.mode].title}</dd></div>
    <div><dt>Зіграно кульок</dt><dd>{stats.ballsPlayed}</dd></div>
    <div><dt>Удари по бамперах</dt><dd>{stats.bumpersHit}</dd></div>
    <div><dt>Активовано мішеней</dt><dd>{stats.targetsHit}</dd></div>
    <div><dt>Пройдено рамп</dt><dd>{stats.rampsCompleted}</dd></div>
    <div><dt>Найкраще комбо</dt><dd>×{stats.maxCombo} <small>({stats.maxComboChain} поспіль)</small></dd></div>
    <div><dt>Виконано місій</dt><dd>{stats.missionsCompleted}</dd></div>
    <div><dt>Додаткові кульки</dt><dd>{stats.extraBalls}</dd></div>
    <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
  </dl>
);

interface ResultProps {
  stats: PinballStats;
  best: number;
  isNewRecord: boolean;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
  onGames: () => void;
}

export const GameOverScreen = ({ stats, best, isNewRecord, save, onRetrySave, onPlayAgain, onMenu, onGames }: ResultProps) => (
  <div className={`game-screen game-screen--wide pb-screen${stats.victory ? " pb-victory" : ""}`}>
    {stats.victory ? <h2>🏆 Усі місії виконано!</h2> : <h2>Game Over</h2>}
    {stats.endReason === "time" && <p className="game-muted">Час вийшов</p>}
    {isNewRecord && <div className="game-record"><TrophyOutlined /> Новий рекорд!</div>}
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(best, stats.score))}{isNewRecord ? "" : " · рекорд не побито"}</p>
    <Summary stats={stats} />
    <SaveInfo save={save} onRetry={onRetrySave} />
    <div className="pb-buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={onPlayAgain}>Play Again</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<AppstoreOutlined />} onClick={onGames}>Ігри</Button>
    </div>
    <p className="game-screen__hint">R або Enter — нова гра</p>
  </div>
);
