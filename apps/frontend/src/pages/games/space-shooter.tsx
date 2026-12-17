import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Segmented, Slider, Switch, Tag, message } from "antd";
import {
  AppstoreOutlined,
  CaretRightOutlined,
  ReloadOutlined,
  SettingOutlined,
  SoundOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  SPACE_BONUS_INFO,
  SPACE_BONUSES,
  SPACE_LEVELS,
  SPACE_MODES,
  SPACE_PLAYABLE_MODES,
  SPACE_WEAPONS,
  SPACE_WEAPON_INFO,
  spaceLevel,
  spaceMoveFor,
  type SpaceMode,
  type SpaceMove,
  type SpaceProgression,
} from "@pkg/shared";
import {
  GameControlButtons,
  GamePageHeader,
  SaveInfo,
  isPlaying,
  useBestScore,
  useGameKeyboard,
} from "../../components/games/common/GameUi.js";
import { useSpaceShooter } from "../../components/games/space-shooter/useSpaceShooter.js";
import { SpaceCanvas, type QualitySetting } from "../../components/games/space-shooter/SpaceCanvas.js";
import { SpaceHud } from "../../components/games/space-shooter/SpaceHud.js";
import { TouchControls } from "../../components/games/space-shooter/TouchControls.js";
import { DEFAULT_SOUND, SpaceAudio, type SoundSettings } from "../../components/games/space-shooter/audio.js";
import { formatClock, formatDuration } from "../../lib/format-duration.js";

interface Prefs {
  difficulty: number;
  mode: SpaceMode;
  progression: SpaceProgression;
  controls: "joystick" | "drag";
  autoFire: boolean;
  quality: QualitySetting;
  sound: SoundSettings;
}

const PREFS_KEY = "games:space-shooter:prefs";
const DEFAULT_PREFS: Prefs = {
  difficulty: 1, mode: "classic", progression: "manual", controls: "drag", autoFire: false, quality: "auto", sound: DEFAULT_SOUND,
};
const readPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const prefs = { ...DEFAULT_PREFS, ...p, sound: { ...DEFAULT_SOUND, ...p.sound } };
    if (!SPACE_PLAYABLE_MODES.includes(prefs.mode)) prefs.mode = "classic";
    if (!SPACE_LEVELS.some((l) => l.level === prefs.difficulty)) prefs.difficulty = 1;
    return prefs;
  } catch {
    return DEFAULT_PREFS;
  }
};
const writePrefs = (p: Prefs) => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
const FIRE_KEYS = new Set(["Space", "KeyJ", "KeyK"]);
const BOMB_KEYS = new Set(["KeyB", "KeyX", "ShiftLeft", "ShiftRight"]);
const SOON_MODES = (Object.keys(SPACE_MODES) as SpaceMode[]).filter((m) => !SPACE_MODES[m].available);
const fmt = (n: number) => n.toLocaleString("uk-UA");

export const SpaceShooterPage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  const best = useBestScore("space-shooter");
  const { game, status, save, start, reset, togglePause, input, retrySave, now } = useSpaceShooter(best.onSaved);
  const gameRef = useRef(game);
  gameRef.current = game;

  const audio = useMemo(() => new SpaceAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  useEffect(() => {
    if (status === "running") audio.startMusic();
    else audio.stopMusic();
  }, [audio, status]);

  // --- input state (keyboard + touch), synced to the engine as state changes ---
  const keys = useRef(new Set<string>());
  const touchFire = useRef(false);
  const dragFire = useRef(false);
  const autoFire = useRef(prefs.autoFire);
  autoFire.current = prefs.autoFire;

  const syncMove = useCallback(() => {
    let dx = 0;
    let dy = 0;
    for (const k of keys.current) {
      const v = MOVE_KEYS[k];
      if (v) { dx += v[0]; dy += v[1]; }
    }
    input(spaceMoveFor(dx, dy));
  }, [input]);
  const syncFire = useCallback(() => {
    const held = [...keys.current].some((k) => FIRE_KEYS.has(k)) || touchFire.current || dragFire.current || autoFire.current;
    input(held ? "fireOn" : "fireOff");
  }, [input]);

  // Keys released while paused, and auto-fire, are applied as soon as the game runs again.
  useEffect(() => {
    if (status !== "running") return;
    syncMove();
    syncFire();
  }, [status, syncMove, syncFire, prefs.autoFire]);

  const startGame = useCallback(async (p: Prefs = prefs) => {
    audio.unlock();
    best.snapshot();
    try {
      await start({ difficulty: p.difficulty, mode: p.mode, progression: p.mode === "survival" ? "progressive" : p.progression });
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, prefs, start]);
  const onStart = useCallback(() => void startGame(), [startGame]);
  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);

  const onGameKey = useCallback((e: KeyboardEvent) => {
    if (MOVE_KEYS[e.code]) {
      keys.current.add(e.code);
      if (!e.repeat) syncMove();
      return true;
    }
    if (FIRE_KEYS.has(e.code)) {
      keys.current.add(e.code);
      if (!e.repeat) syncFire();
      return true;
    }
    if (BOMB_KEYS.has(e.code)) {
      if (!e.repeat) input("bomb");
      return true;
    }
    if (e.code === "KeyQ" || e.code === "KeyE") {
      if (!e.repeat) input(e.code === "KeyQ" ? "prevWeapon" : "nextWeapon");
      return true;
    }
    return false;
  }, [input, syncMove, syncFire]);
  useGameKeyboard({ status, onStart, onTogglePause, onGameKey });

  useEffect(() => {
    const onUp = (e: KeyboardEvent) => {
      if (!keys.current.delete(e.code)) return;
      if (MOVE_KEYS[e.code]) syncMove();
      if (FIRE_KEYS.has(e.code)) syncFire();
    };
    const onBlur = () => keys.current.clear();
    const unlock = () => audio.unlock();
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", unlock);
    };
  }, [audio, syncMove, syncFire]);

  const onDragMove = useCallback((move: SpaceMove) => input(move), [input]);
  const onDragFire = useCallback((on: boolean) => { dragFire.current = on; syncFire(); }, [syncFire]);
  const onTouchFire = useCallback((on: boolean) => { touchFire.current = on; syncFire(); }, [syncFire]);
  const onTouchMove = useCallback((move: SpaceMove) => input(move), [input]);

  // --- view ---
  const active = status !== "idle" ? game : null;
  const stats = active?.stats();
  const score = stats?.score ?? 0;
  const bestShown = Math.max(best.best ?? 0, score);
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const locked = isPlaying(status) || status === "starting";
  const p = active?.player;
  const owned = p ? SPACE_WEAPONS.filter((w) => p.weapons[w] > 0).length : 1;

  const setup = (
    <>
      <div className="game-setting">
        <span>Складність</span>
        <Segmented
          block
          value={prefs.difficulty}
          disabled={locked}
          options={SPACE_LEVELS.map((l) => ({ value: l.level, label: <span title={`${l.name}: ${l.description}`}>{l.level}</span> }))}
          onChange={(v) => updatePrefs({ difficulty: Number(v) })}
        />
        <small className="game-muted"><b>{spaceLevel(prefs.difficulty).name}</b> — {spaceLevel(prefs.difficulty).description}</small>
      </div>
      <div className="game-setting">
        <span>Режим гри</span>
        <Segmented
          block
          value={prefs.mode}
          disabled={locked}
          options={SPACE_PLAYABLE_MODES.map((m) => ({ value: m, label: SPACE_MODES[m].title }))}
          onChange={(v) => updatePrefs({ mode: v as SpaceMode })}
        />
        <small className="game-muted">{SPACE_MODES[prefs.mode].description}</small>
      </div>
      <div className="game-setting">
        <span>Складність під час гри</span>
        <Segmented
          block
          value={prefs.mode === "survival" ? "progressive" : prefs.progression}
          disabled={locked || prefs.mode === "survival"}
          options={[{ value: "manual", label: "Manual" }, { value: "progressive", label: "Progressive" }]}
          onChange={(v) => updatePrefs({ progression: v as SpaceProgression })}
        />
        <small className="game-muted">
          {prefs.mode === "survival"
            ? "У Survival складність завжди зростає з часом."
            : prefs.progression === "manual"
              ? "Рівень не змінюється; кожна хвиля трохи складніша за попередню."
              : "Після кожного боса складність підвищується (до Expert), далі зростає інтенсивність."}
        </small>
      </div>
    </>
  );

  const overlay =
    status === "idle" || status === "starting" ? (
      <div className="game-screen game-screen--wide ss-setup">
        <h2>🚀 Space Shooter</h2>
        {setup}
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={status === "starting"} onClick={onStart}>
          Почати
        </Button>
        <p className="game-screen__hint">або Enter · керування: стрілки/WASD, вогонь — Space</p>
      </div>
    ) : status === "paused" ? (
      <div className="game-screen">
        <h2>Пауза</h2>
        <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onTogglePause}>Продовжити</Button>
        <p className="game-screen__hint">P або Esc — продовжити</p>
      </div>
    ) : status === "over" && stats ? (
      <div className="game-screen game-screen--wide ss-result">
        {isNewRecord ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div> : <h2>Game Over</h2>}
        <div className="game-screen__score">{fmt(score)}</div>
        <p className="game-muted">Найкращий рекорд: {fmt(Math.max(best.bestBeforeGame, score))}</p>
        <dl className="snake-summary">
          <div><dt>Астероїдів</dt><dd>{stats.asteroidsDestroyed}</dd></div>
          <div><dt>Ворогів</dt><dd>{stats.enemiesDestroyed}</dd></div>
          <div><dt>Босів</dt><dd>{stats.bossesDefeated}</dd></div>
          <div><dt>Макс. хвиля</dt><dd>{stats.maxWave}</dd></div>
          <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
          <div><dt>Макс. складність</dt><dd>{spaceLevel(stats.level).name}</dd></div>
          <div><dt>Бонусів</dt><dd>{stats.bonusesCollected}</dd></div>
          <div><dt>Макс. Combo</dt><dd>×{stats.maxCombo}</dd></div>
          <div><dt>Зброї</dt><dd>{stats.weaponsUsed} / {SPACE_WEAPONS.length}</dd></div>
          <div><dt>Отримано шкоди</dt><dd>{stats.damageTaken}</dd></div>
        </dl>
        <SaveInfo save={save} onRetry={retrySave} />
        <div className="ms-result__buttons">
          <Button type="primary" icon={<ReloadOutlined />} onClick={onStart}>Play Again</Button>
          <Button icon={<SettingOutlined />} onClick={reset}>Change Difficulty</Button>
          <Button icon={<AppstoreOutlined />} onClick={() => navigate("/games")}>Return to Games</Button>
        </div>
        <p className="game-screen__hint">Enter — нова гра</p>
      </div>
    ) : null;

  return (
    <div className="games-page ss-page">
      <GamePageHeader title="Space Shooter" status={status} />

      <div className="game-layout ss-layout">
        <div className="game-center ss-center">
          <SpaceHud game={active} best={bestShown} />
          <SpaceCanvas
            gameRef={gameRef}
            status={status}
            now={now}
            audio={audio}
            quality={prefs.quality}
            dragControl={prefs.controls === "drag"}
            onDragMove={onDragMove}
            onDragFire={onDragFire}
            overlay={overlay}
          />
          <TouchControls
            scheme={prefs.controls}
            disabled={status !== "running"}
            bombs={p?.bombs ?? 0}
            canSwitch={owned > 1}
            firing={active?.firing ?? false}
            onMove={onTouchMove}
            onFire={onTouchFire}
            onBomb={() => input("bomb")}
            onSwitch={() => input("nextWeapon")}
          />
        </div>

        <aside className="game-side game-side--right">
          <Card size="small" className="game-panel ss-panel">
            <div className="game-stat"><span>Score</span><b>{fmt(score)}</b></div>
            <div className="game-stat"><span>Best Score</span><b>{best.best === null ? "…" : fmt(bestShown)}</b></div>
            <div className="game-stat"><span>Lives</span><b>{p?.lives ?? 3}</b></div>
            <div className="game-stat"><span>Health</span><b>{Math.max(0, p?.health ?? 100)} / 100</b></div>
            <div className="game-stat"><span>Shield</span><b>{p && p.shieldTicks > 0 ? `${Math.ceil(p.shieldTicks / 60)} с` : "—"}</b></div>
            <div className="game-stat"><span>Weapon</span><b>{SPACE_WEAPON_INFO[p?.weapon ?? "laser"].title}</b></div>
            <div className="game-stat"><span>Wave</span><b>{active?.wave ?? 1}</b></div>
            <div className="game-stat"><span>Difficulty</span><b>{spaceLevel(active?.level ?? prefs.difficulty).name}</b></div>
            <div className="game-stat"><span>Enemies Destroyed</span><b>{stats?.enemiesDestroyed ?? 0}</b></div>
            <div className="game-stat"><span>Asteroids Destroyed</span><b>{stats?.asteroidsDestroyed ?? 0}</b></div>
            <div className="game-stat">
              <span>Boss Health</span>
              <b>{active?.boss ? `${Math.max(0, Math.ceil(active.boss.hp))} / ${active.boss.maxHp}` : "—"}</b>
            </div>
            <div className="game-stat"><span>Combo</span><b>×{active?.comboMultiplier ?? 1} <small>(max ×{stats?.maxCombo ?? 1})</small></b></div>
            <div className="game-stat"><span>Game Time</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
          </Card>
          <GameControlButtons status={status} onStart={onStart} onTogglePause={onTogglePause} />
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">
            <div className="game-setting game-setting--row">
              <span>Звук увімкнено</span>
              <Switch checked={!prefs.sound.muted} onChange={(on) => { audio.unlock(); updatePrefs({ sound: { ...prefs.sound, muted: !on } }); }} />
            </div>
            <div className="game-setting">
              <span>Музика</span>
              <Slider min={0} max={100} value={Math.round(prefs.sound.music * 100)} disabled={prefs.sound.muted}
                onChange={(v) => updatePrefs({ sound: { ...prefs.sound, music: v / 100 } })} />
            </div>
            <div className="game-setting">
              <span>Ефекти</span>
              <Slider min={0} max={100} value={Math.round(prefs.sound.sfx * 100)} disabled={prefs.sound.muted}
                onChange={(v) => updatePrefs({ sound: { ...prefs.sound, sfx: v / 100 } })} />
            </div>
          </Card>
        </aside>

        <aside className="game-side game-side--left">
          <Card size="small" title="Налаштування" className="game-panel">
            {setup}
            <div className="game-setting game-setting--row">
              <span>Автострільба</span>
              <Switch checked={prefs.autoFire} onChange={(v) => updatePrefs({ autoFire: v })} />
            </div>
            <div className="game-setting">
              <span>Сенсорне керування</span>
              <Segmented
                block
                value={prefs.controls}
                options={[{ value: "drag", label: "Палець" }, { value: "joystick", label: "Джойстик" }]}
                onChange={(v) => updatePrefs({ controls: v as Prefs["controls"] })}
              />
            </div>
            <div className="game-setting">
              <span>Графіка</span>
              <Segmented
                block
                value={prefs.quality}
                options={[{ value: "auto", label: "Авто" }, { value: "high", label: "Висока" }, { value: "low", label: "Низька" }]}
                onChange={(v) => updatePrefs({ quality: v as QualitySetting })}
              />
            </div>
            <small className="game-muted">Незабаром: {SOON_MODES.map((m) => SPACE_MODES[m].title).join(", ")}.</small>
          </Card>
          <Card size="small" title="Керування та бонуси" className="game-panel game-help">
            <ul>
              <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> / <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — рух</li>
              <li><kbd>Space</kbd> (утримувати) — вогонь · <kbd>B</kbd> — бомба</li>
              <li><kbd>Q</kbd>/<kbd>E</kbd> — змінити зброю · <kbd>P</kbd>/<kbd>Esc</kbd> — пауза</li>
              <li>Combo зростає кожні 8 знищень без пошкоджень (до ×5)</li>
              <li>Бос — після кожних 5 хвиль</li>
            </ul>
            <div className="ss-legend">
              {SPACE_BONUSES.map((b) => (
                <span key={b} title={SPACE_BONUS_INFO[b].description} style={{ ["--c" as string]: SPACE_BONUS_INFO[b].color }}>
                  {SPACE_BONUS_INFO[b].title}
                </span>
              ))}
            </div>
            {status === "over" && stats && stats.weaponsUsed < SPACE_WEAPONS.length && (
              <Tag className="ss-tip">Порада: збирайте Weapon Upgrade, щоб відкрити нову зброю</Tag>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
};
