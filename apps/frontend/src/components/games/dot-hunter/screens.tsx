import type { ReactNode } from "react";
import { Button, Segmented, Slider, Switch } from "antd";
import {
  AppstoreOutlined,
  CaretRightOutlined,
  FlagOutlined,
  HomeOutlined,
  ReloadOutlined,
  StepForwardOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import {
  DH_DIFFICULTIES,
  DH_LEVEL_COUNT,
  dhDifficulty,
  type DotHunterStats,
  type DhLevelSummary,
} from "@pkg/shared";
import { SaveInfo } from "../common/GameUi.js";
import type { SaveState } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";
import { formatDuration } from "../../../lib/format-duration.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

/** Effects / music on-off switches and volume sliders. */
export const SoundSettingsPanel = ({ sound, onChange }: { sound: SoundSettings; onChange: (s: SoundSettings) => void }) => (
  <div className="dh-sound">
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

/** Difficulty picker (locked while a game is on). */
export const DifficultyPicker = ({ difficulty, locked, onChange }: { difficulty: number; locked: boolean; onChange: (d: number) => void }) => (
  <div className="game-setting">
    <span>Складність</span>
    <Segmented
      block value={difficulty} disabled={locked}
      options={DH_DIFFICULTIES.map((d) => ({ value: d.level, label: d.name }))}
      onChange={(v) => onChange(Number(v))}
    />
    <small className="game-muted">{dhDifficulty(difficulty).description}</small>
  </div>
);

/** The title animation: the runner chomping along a row of dots, chased by a ghost. */
const TitleRun = () => (
  <div className="dh-title-run" aria-hidden>
    <span className="dh-title-run__dots">• • • • • • • •</span>
    <span className="dh-title-run__runner" />
    <span className="dh-title-run__ghost" />
  </div>
);

export const MainMenu = ({
  setup, sound, best, starting, onPlay,
}: { setup: ReactNode; sound: ReactNode; best: number | null; starting: boolean; onPlay: () => void }) => (
  <div className="game-screen game-screen--wide dh-screen">
    <h2 className="dh-title">DotHunter</h2>
    <TitleRun />
    <p className="game-muted dh-record">Особистий рекорд: <b>{best === null ? "…" : fmt(best)}</b></p>
    {setup}
    <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={starting} onClick={onPlay}>Play</Button>
    <details className="dh-details">
      <summary>Налаштування звуку</summary>
      {sound}
    </details>
    <ul className="dh-rules">
      <li>Збирайте всі точки лабіринту (10 очок), щоб пройти рівень; бонусні предмети дають від 100 до 5000.</li>
      <li>Велика енергетична точка (50) лякає привидів — їх можна з'їсти: 200 → 400 → 800 → 1600.</li>
      <li>Чотири привиди полюють по-різному: Blaze переслідує, Vexa влаштовує засідки, Jinx оточує, Drift непередбачуваний.</li>
      <li>Напрямок можна натиснути заздалегідь — поворот виконається на найближчому перехресті.</li>
    </ul>
    <p className="game-screen__hint">Enter — грати · стрілки / WASD — рух · Space — старт · P / Esc — пауза</p>
  </div>
);

/** Board visible, runner at the start: waits for Space / the button. */
export const ReadyScreen = ({ level, onStart }: { level: number; onStart: () => void }) => (
  <div className="game-screen dh-screen dh-ready">
    <h2>Ready?</h2>
    <p className="game-muted">Рівень {level}</p>
    <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onStart} autoFocus>Start</Button>
    <p className="game-screen__hint">Space або тап по лабіринту — почати</p>
  </div>
);

export const PauseMenu = ({
  sound, onResume, onRestart, onMenu, onEnd,
}: { sound: ReactNode; onResume: () => void; onRestart: () => void; onMenu: () => void; onEnd: () => void }) => (
  <div className="game-screen game-screen--wide dh-screen">
    <h2>Пауза</h2>
    <div className="dh-buttons">
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onResume}>Continue</Button>
      <Button icon={<ReloadOutlined />} onClick={onRestart}>Restart</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<FlagOutlined />} onClick={onEnd}>Завершити й зберегти</Button>
    </div>
    {sound}
    <p className="game-screen__hint">P або Esc — продовжити · Restart і Main Menu скасовують гру без збереження</p>
  </div>
);

export const LevelCompleteScreen = ({ summary, onNext }: { summary: DhLevelSummary; onNext: () => void }) => (
  <div className="game-screen game-screen--wide dh-screen">
    <h2>Level {summary.level} Complete!</h2>
    <p className="game-muted">
      {summary.mazeName}{summary.perfect && " · 🛡️ без втрат"}{summary.allBonuses && " · 🍒 всі бонуси"}
    </p>
    <div className="game-screen__score">+{fmt(summary.points)}</div>
    <dl className="snake-summary">
      <div><dt>Зібрано точок</dt><dd>{summary.dots}</dd></div>
      <div><dt>З'їдено привидів</dt><dd>{summary.ghostsEaten}</dd></div>
      <div><dt>Бонусів</dt><dd>{summary.bonusesCollected} / {summary.bonusesTotal}</dd></div>
      <div><dt>Час</dt><dd>{formatDuration(summary.durationMs / 1000)}</dd></div>
      <div><dt>Бонус за рівень</dt><dd>+{fmt(summary.clearBonus)}</dd></div>
      {summary.perfect && <div><dt>Без втрати життя</dt><dd>+{fmt(summary.perfectBonus)}</dd></div>}
      {summary.allBonuses && <div><dt>Усі бонуси</dt><dd>+{fmt(summary.collectorBonus)}</dd></div>}
    </dl>
    {summary.level === DH_LEVEL_COUNT && <p className="dh-victory">🏆 Усі {DH_LEVEL_COUNT} рівнів пройдено! Далі — нескінченне продовження.</p>}
    <Button type="primary" size="large" icon={<StepForwardOutlined />} onClick={onNext} autoFocus>Next Level</Button>
    <p className="game-screen__hint">Space — наступний рівень</p>
  </div>
);

interface ResultProps {
  stats: DotHunterStats;
  best: number;
  isNewRecord: boolean;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
  onGames: () => void;
}

export const GameOverScreen = ({ stats, best, isNewRecord, save, onRetrySave, onPlayAgain, onMenu, onGames }: ResultProps) => (
  <div className="game-screen game-screen--wide dh-screen">
    {isNewRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>Game Over</h2>}
    {stats.victory && <p className="dh-victory">🏆 Перемога: пройдено {stats.levelsCompleted} рівнів</p>}
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(best, stats.score))}</p>
    <dl className="snake-summary">
      <div><dt>Досягнутий рівень</dt><dd>{stats.level}</dd></div>
      <div><dt>Пройдено рівнів</dt><dd>{stats.levelsCompleted}</dd></div>
      <div><dt>Зібрано точок</dt><dd>{fmt(stats.dotsCollected)}</dd></div>
      <div><dt>Енергетичних точок</dt><dd>{stats.powerPelletsCollected}</dd></div>
      <div><dt>З'їдено привидів</dt><dd>{stats.ghostsEaten}</dd></div>
      <div><dt>Найкраще комбо</dt><dd>{stats.maxGhostCombo}</dd></div>
      <div><dt>Бонусів</dt><dd>{stats.bonusesCollected}</dd></div>
      <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
    </dl>
    <SaveInfo save={save} onRetry={onRetrySave} />
    <div className="dh-buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={onPlayAgain}>Play Again</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<AppstoreOutlined />} onClick={onGames}>Ігри</Button>
    </div>
    <p className="game-screen__hint">R або Enter — нова гра</p>
  </div>
);
