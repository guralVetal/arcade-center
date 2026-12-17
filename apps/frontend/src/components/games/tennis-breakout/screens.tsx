import type { ReactNode } from "react";
import { Button, Segmented, Slider, Switch } from "antd";
import {
  AppstoreOutlined,
  CaretRightOutlined,
  HomeOutlined,
  ReloadOutlined,
  RocketOutlined,
  StepForwardOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import {
  TB_CLASSIC_LEVEL_COUNT,
  TB_DIFFICULTIES,
  TB_MODES,
  TB_MODE_CODES,
  tbDifficulty,
  type TbLevelSummary,
  type TbMode,
  type TennisBreakoutStats,
} from "@pkg/shared";
import { SaveInfo } from "../common/GameUi.js";
import type { SaveState } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";
import { formatDuration } from "../../../lib/format-duration.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

/** Effects / music on-off switches and volume sliders. */
export const SoundSettingsPanel = ({ sound, onChange }: { sound: SoundSettings; onChange: (s: SoundSettings) => void }) => (
  <div className="tb-sound">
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

/** Difficulty + mode pickers (locked while a game is on). */
export const GameSetup = ({
  difficulty, mode, locked, onDifficulty, onMode,
}: { difficulty: number; mode: TbMode; locked: boolean; onDifficulty: (d: number) => void; onMode: (m: TbMode) => void }) => (
  <>
    <div className="game-setting">
      <span>Складність</span>
      <Segmented
        block value={difficulty} disabled={locked}
        options={TB_DIFFICULTIES.map((d) => ({ value: d.level, label: d.name }))}
        onChange={(v) => onDifficulty(Number(v))}
      />
      <small className="game-muted">{tbDifficulty(difficulty).description}</small>
    </div>
    <div className="game-setting">
      <span>Режим гри</span>
      <Segmented
        block value={mode} disabled={locked}
        options={TB_MODE_CODES.map((m) => ({ value: m, label: TB_MODES[m].title }))}
        onChange={(v) => onMode(v as TbMode)}
      />
      <small className="game-muted">{TB_MODES[mode].description}</small>
    </div>
  </>
);

export const MainMenu = ({
  setup, sound, best, starting, onPlay,
}: { setup: ReactNode; sound: ReactNode; best: number | null; starting: boolean; onPlay: () => void }) => (
  <div className="game-screen game-screen--wide tb-screen">
    <h2 className="tb-title">🎾 Tennis Breakout</h2>
    <p className="game-muted tb-record">Особистий рекорд: <b>{best === null ? "…" : fmt(best)}</b></p>
    {setup}
    <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={starting} onClick={onPlay}>Play</Button>
    <details className="tb-details">
      <summary>Налаштування звуку</summary>
      {sound}
    </details>
    <ul className="tb-rules">
      <li>Відбивайте м'яч ракеткою та розбивайте всі блоки, щоб пройти рівень.</li>
      <li>Точка удару по струнах задає кут; швидкі серії блоків дають Combo до ×5.</li>
      <li>Ловіть бонуси, що падають, і не пропускайте м'яч за ракетку.</li>
    </ul>
    <p className="game-screen__hint">Enter — грати · миша / ← → / A D — ракетка · Space — подача</p>
  </div>
);

export const PauseMenu = ({
  sound, onResume, onRestartLevel, onMenu,
}: { sound: ReactNode; onResume: () => void; onRestartLevel: () => void; onMenu: () => void }) => (
  <div className="game-screen game-screen--wide tb-screen">
    <h2>Пауза</h2>
    <div className="tb-buttons">
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onResume}>Продовжити</Button>
      <Button icon={<ReloadOutlined />} onClick={onRestartLevel}>Перезапустити рівень</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Вийти в меню</Button>
    </div>
    {sound}
    <p className="game-screen__hint">P або Esc — продовжити · вихід у меню скасовує незавершену гру</p>
  </div>
);

export const LevelCompleteScreen = ({ summary, onNext }: { summary: TbLevelSummary; onNext: () => void }) => (
  <div className="game-screen game-screen--wide tb-screen">
    <h2>Level {summary.level} Complete!</h2>
    <p className="game-muted">{summary.name}{summary.perfect && " · ✨ Perfect"}</p>
    <div className="game-screen__score">+{fmt(summary.points)}</div>
    <dl className="snake-summary">
      <div><dt>Знищено блоків</dt><dd>{summary.bricks}</dd></div>
      <div><dt>Час</dt><dd>{formatDuration(summary.durationMs / 1000)}</dd></div>
      <div><dt>Бонус за життя</dt><dd>+{fmt(summary.lifeBonus)}</dd></div>
      <div><dt>Бонус за час</dt><dd>+{fmt(summary.timeBonus)}</dd></div>
      {summary.perfect && <div><dt>Perfect Level</dt><dd>+{fmt(summary.perfectBonus)}</dd></div>}
    </dl>
    <Button type="primary" size="large" icon={<StepForwardOutlined />} onClick={onNext} autoFocus>Next Level</Button>
    <p className="game-screen__hint">Space — наступний рівень</p>
  </div>
);

const Summary = ({ stats }: { stats: TennisBreakoutStats }) => (
  <dl className="snake-summary">
    <div><dt>Рівень</dt><dd>{stats.level}{stats.mode === "classic" ? ` / ${TB_CLASSIC_LEVEL_COUNT}` : ""}</dd></div>
    <div><dt>Пройдено рівнів</dt><dd>{stats.levelsCompleted}</dd></div>
    <div><dt>Знищено блоків</dt><dd>{stats.bricksDestroyed}</dd></div>
    <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
    <div><dt>Макс. Combo</dt><dd>×{stats.maxCombo}</dd></div>
    <div><dt>Бонусів</dt><dd>{stats.bonusesCollected}</dd></div>
    <div><dt>Ідеальних рівнів</dt><dd>{stats.perfectLevels}</dd></div>
    <div><dt>Залишилось життів</dt><dd>{stats.livesRemaining}</dd></div>
  </dl>
);

interface ResultProps {
  stats: TennisBreakoutStats;
  best: number;
  isNewRecord: boolean;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
  onGames: () => void;
}

export const GameOverScreen = ({ stats, best, isNewRecord, save, onRetrySave, onPlayAgain, onMenu, onGames }: ResultProps) => (
  <div className="game-screen game-screen--wide tb-screen">
    {isNewRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>Game Over</h2>}
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(best, stats.score))}</p>
    <Summary stats={stats} />
    <SaveInfo save={save} onRetry={onRetrySave} />
    <div className="tb-buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={onPlayAgain}>Play Again</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<AppstoreOutlined />} onClick={onGames}>Ігри</Button>
    </div>
    <p className="game-screen__hint">R або Enter — нова гра</p>
  </div>
);

export const VictoryScreen = ({ onEndless, ...p }: ResultProps & { onEndless: () => void }) => (
  <div className="game-screen game-screen--wide tb-screen tb-victory">
    <h2>🏆 Перемога!</h2>
    <p className="game-muted">Усі {TB_CLASSIC_LEVEL_COUNT} рівнів пройдено</p>
    {p.isNewRecord && <div className="game-record"><TrophyOutlined /> Новий рекорд!</div>}
    <div className="game-screen__score">{fmt(p.stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(p.best, p.stats.score))}</p>
    <Summary stats={p.stats} />
    <SaveInfo save={p.save} onRetry={p.onRetrySave} />
    <div className="tb-buttons">
      <Button type="primary" icon={<RocketOutlined />} onClick={onEndless}>Грати Endless</Button>
      <Button icon={<ReloadOutlined />} onClick={p.onPlayAgain}>Play Again</Button>
      <Button icon={<HomeOutlined />} onClick={p.onMenu}>Main Menu</Button>
    </div>
  </div>
);
