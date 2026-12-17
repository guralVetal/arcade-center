import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, Modal, message } from "antd";
import { SoundOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  TD_ABILITIES,
  TD_ABILITY_DEFS,
  TD_CHALLENGES,
  TD_DIFFICULTIES,
  TD_DIFFICULTY,
  TD_ENEMIES,
  TD_MAPS,
  TD_MODES,
  TD_TARGETING,
  TD_TOWERS,
  TD_TOWER_TYPES,
  tdChallenge,
  tdMap,
  type ActiveGameSession,
  type SavedGameResult,
  type TdAbility,
  type TdFx,
  type TdTargeting,
  type TdTowerType,
} from "@pkg/shared";
import { GamePageHeader, isPlaying } from "../../components/games/common/GameUi.js";
import { useTowerDefense, type AutosaveState, type TdOptions } from "../../components/games/tower-defense/useTowerDefense.js";
import { TdCanvas } from "../../components/games/tower-defense/TdCanvas.js";
import { TdControls, TdHud } from "../../components/games/tower-defense/TdHud.js";
import { TowerShop } from "../../components/games/tower-defense/TowerShop.js";
import { TowerInfoPanel } from "../../components/games/tower-defense/TowerInfoPanel.js";
import { AbilityBar } from "../../components/games/tower-defense/AbilityBar.js";
import { DEFAULT_SOUND, TdAudio, type SoundSettings } from "../../components/games/tower-defense/audio.js";
import type { TdView } from "../../components/games/tower-defense/renderer.js";
import {
  GameOverScreen,
  PauseScreen,
  StartScreen,
  TdBanner,
  TdSetup,
  VictoryChoice,
  type TdBannerData,
} from "../../components/games/tower-defense/screens.js";
import { SoundSettingsPanel } from "../../components/games/pinball/screens.js";
import { api } from "../../api/endpoints.js";
import { formatClock } from "../../lib/format-duration.js";

interface Prefs {
  /** Bumped when the stored shape changes; anything else is discarded. */
  v: 1;
  options: TdOptions;
  sound: SoundSettings;
}

export const TD_PREFS_KEY = "games:tower-defense:prefs";
const DEFAULT_OPTIONS: TdOptions = { mode: "classic", difficulty: "normal", mapId: "green-valley" };
const DEFAULT_PREFS: Prefs = { v: 1, options: DEFAULT_OPTIONS, sound: DEFAULT_SOUND };

/** Preferences survive reloads; a different version or anything invalid falls back to defaults. */
export const readTdPrefs = (): Prefs => {
  try {
    const raw = localStorage.getItem(TD_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    if (p.v !== 1 || typeof p.options !== "object" || p.options === null) return DEFAULT_PREFS;
    const o = p.options;
    const options: TdOptions = {
      mode: TD_MODES.includes(o.mode) ? o.mode : "classic",
      difficulty: TD_DIFFICULTIES.includes(o.difficulty) ? o.difficulty : "normal",
      mapId: TD_MAPS.some((m) => m.id === o.mapId && m.available) ? o.mapId : "green-valley",
    };
    if (options.mode === "challenge") options.challengeId = tdChallenge(o.challengeId)?.id ?? TD_CHALLENGES[0]!.id;
    const vol = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
    const s = (p.sound ?? {}) as Partial<SoundSettings>;
    return {
      v: 1, options,
      sound: {
        sfxOn: s.sfxOn !== false, musicOn: s.musicOn !== false,
        sfxVolume: vol(s.sfxVolume, DEFAULT_SOUND.sfxVolume), musicVolume: vol(s.musicVolume, DEFAULT_SOUND.musicVolume),
      },
    };
  } catch {
    return DEFAULT_PREFS;
  }
};
const writePrefs = (p: Prefs) => {
  try { localStorage.setItem(TD_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
};

/** Personal best for one difficulty + mode (results of different settings aren't compared). */
function useBest(difficulty: number, mode: string) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api.games.myStatistics("tower-defense", "all", difficulty, undefined, mode)
      .then((s) => { if (!cancelled) setBest(s.bestScore); })
      .catch(() => { if (!cancelled) setBest(0); });
    return () => { cancelled = true; };
  }, [difficulty, mode]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => setBestBeforeGame(best ?? 0), [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

const AUTOSAVE_TEXT: Record<AutosaveState, string> = {
  idle: "прогрес ще не збережено",
  saving: "збереження…",
  saved: "прогрес збережено на сервері",
  error: "не вдалося зберегти прогрес",
};

const KEY_TOWERS: Record<string, TdTowerType> = Object.fromEntries(TD_TOWER_TYPES.map((t) => [`Digit${TD_TOWERS[t].key}`, t]));
const KEY_ABILITIES: Record<string, TdAbility> = Object.fromEntries(TD_ABILITIES.map((a) => [`Key${TD_ABILITY_DEFS[a].key}`, a]));

export const TowerDefensePage = () => {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(readTdPrefs);
  const updatePrefs = useCallback((p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    writePrefs(next);
    return next;
  }), []);
  const setOptions = useCallback((o: Partial<TdOptions>) => setPrefs((old) => {
    const options = { ...old.options, ...o };
    if (options.mode !== "challenge") delete options.challengeId;
    const next = { ...old, options };
    writePrefs(next);
    return next;
  }), []);

  const best = useBest(TD_DIFFICULTY[prefs.options.difficulty].level, prefs.options.mode);
  const td = useTowerDefense(best.onSaved);
  const { game, status, save, reset, togglePause, perform, retrySave, now, autosave, startNew, resumeSaved, saveNow } = td;
  const gameRef = useRef(game);
  gameRef.current = game;
  const active = status !== "idle" ? game : null;
  const map = active?.map ?? tdMap(prefs.options.mapId);

  // --- saved (unfinished) game on the server ---
  const [saved, setSaved] = useState<ActiveGameSession | null>(null);
  const [checkingSaved, setCheckingSaved] = useState(true);
  const loadSaved = useCallback(() => {
    setCheckingSaved(true);
    api.games.activeSession("tower-defense")
      .then((s) => setSaved(s && s.progress ? s : null))
      .catch(() => setSaved(null))
      .finally(() => setCheckingSaved(false));
  }, []);
  useEffect(() => { loadSaved(); }, [loadSaved]);

  // --- sound ---
  const audio = useMemo(() => new TdAudio(), []);
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => audio.setSettings(prefs.sound), [audio, prefs.sound]);
  useEffect(() => {
    if (status === "running" && prefs.sound.musicOn) audio.startMusic();
    else audio.stopMusic();
  }, [audio, status, prefs.sound.musicOn]);
  const setSound = useCallback((sound: SoundSettings) => { audio.unlock(); updatePrefs({ sound }); }, [audio, updatePrefs]);
  const soundOn = prefs.sound.sfxOn || prefs.sound.musicOn;
  const toggleSound = useCallback(() => setSound({ ...prefs.sound, sfxOn: !soundOn, musicOn: !soundOn }), [prefs.sound, setSound, soundOn]);

  // --- tools: build type / selected tower / aimed ability (mirrored into a ref the canvas reads) ---
  const viewRef = useRef<TdView>({ hoverCell: null, buildType: null, selectedCell: null, aimAbility: null });
  const [buildType, setBuildTypeState] = useState<TdTowerType | null>(null);
  const [selectedCell, setSelectedState] = useState<number | null>(null);
  const [aimAbility, setAimState] = useState<TdAbility | null>(null);
  const setTool = useCallback((tool: { build?: TdTowerType | null; select?: number | null; aim?: TdAbility | null }) => {
    const v = viewRef.current;
    v.buildType = tool.build ?? null;
    v.selectedCell = tool.select ?? null;
    v.aimAbility = tool.aim ?? null;
    setBuildTypeState(v.buildType);
    setSelectedState(v.selectedCell);
    setAimState(v.aimAbility);
  }, []);
  const clearTool = useCallback(() => setTool({}), [setTool]);
  const hasTool = buildType !== null || selectedCell !== null || aimAbility !== null;

  // --- banners (wave start / clear, boss warning) ---
  const [banner, setBanner] = useState<TdBannerData | null>(null);
  const bannerTimer = useRef<number | undefined>(undefined);
  const showBanner = useCallback((b: TdBannerData, ms: number) => {
    window.clearTimeout(bannerTimer.current);
    setBanner(b);
    bannerTimer.current = window.setTimeout(() => setBanner(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(bannerTimer.current), []);
  const onFx = useCallback((fx: TdFx[]) => {
    for (const f of fx) {
      if (f.kind === "bossSpawn") showBanner({ kind: "boss", boss: f.boss, wave: gameRef.current?.wave ?? 0 }, 3500);
      else if (f.kind === "waveClear") showBanner({ kind: "wave", wave: f.wave, gold: f.gold, perfect: f.perfect }, 2200);
      else if (f.kind === "waveStart") showBanner({ kind: "start", wave: f.wave, label: f.label }, 1800);
    }
  }, [showBanner]);

  // --- game flow ---
  const startGame = useCallback(async () => {
    audio.unlock();
    best.snapshot();
    clearTool();
    setBanner(null);
    try {
      await startNew(prefs.options);
      setSaved(null);
    } catch {
      message.error("Не вдалося розпочати гру. Спробуйте ще раз.");
    }
  }, [audio, best, clearTool, prefs.options, startNew]);

  const confirmRestart = useCallback(() => {
    if (!isPlaying(status)) { void startGame(); return; }
    Modal.confirm({
      title: "Почати нову гру?",
      content: "Поточна партія буде скасована й не зарахується.",
      okText: "Почати заново",
      cancelText: "Скасувати",
      onOk: () => void startGame(),
    });
  }, [startGame, status]);

  const continueSaved = useCallback(() => {
    if (!saved) return;
    audio.unlock();
    clearTool();
    const engine = resumeSaved(saved);
    if (!engine) {
      message.error("Збережену гру не вдалося відновити.");
      return;
    }
    const s = saved.settings;
    setOptions({ mode: s.mode as TdOptions["mode"], difficulty: s.difficulty as TdOptions["difficulty"], mapId: String(s.mapId), ...(s.challengeId ? { challengeId: String(s.challengeId) } : {}) });
    best.snapshot();
    setSaved(null);
  }, [audio, best, clearTool, resumeSaved, saved, setOptions]);

  const discardSaved = useCallback(() => {
    api.games.abandonSession("tower-defense").catch(() => undefined);
    setSaved(null);
  }, []);

  const toMenu = useCallback(() => {
    void saveNow().finally(() => {
      reset();
      clearTool();
      loadSaved();
    });
  }, [clearTool, loadSaved, reset, saveNow]);

  const onTogglePause = useCallback(() => { audio.unlock(); togglePause(); }, [audio, togglePause]);

  const act = useCallback((ok: boolean) => { if (!ok) audio.sound("error"); return ok; }, [audio]);
  const startWave = useCallback(() => act(perform("wave")), [act, perform]);
  const setSpeed = useCallback((s: number) => perform("speed", s), [perform]);
  const setAuto = useCallback((on: boolean) => perform("auto", on ? 1 : 0), [perform]);

  const triggerAbility = useCallback((a: TdAbility) => {
    audio.unlock();
    if (TD_ABILITY_DEFS[a].targeted) {
      setTool({ aim: viewRef.current.aimAbility === a ? null : a });
      return;
    }
    act(perform("ability", TD_ABILITIES.indexOf(a), 0));
  }, [act, audio, perform, setTool]);

  const selectBuild = useCallback((t: TdTowerType | null) => {
    audio.unlock();
    setTool({ build: t });
  }, [audio, setTool]);

  const onCell = useCallback((cell: number, touch: boolean) => {
    const g = gameRef.current;
    if (!g || status !== "running") return;
    const v = viewRef.current;
    if (v.aimAbility) {
      const a = v.aimAbility;
      if (act(perform("ability", TD_ABILITIES.indexOf(a), cell))) setTool({});
      return;
    }
    const tower = g.towerOn(cell);
    if (v.buildType && !tower) {
      // Touch: the first tap previews (range + placement colour), the second one builds.
      if (touch && v.hoverCell !== cell) { v.hoverCell = cell; return; }
      const blocker = g.buildBlocker(v.buildType, cell);
      if (blocker) {
        audio.sound("error");
        void message.warning({ content: blocker, key: "td-build", duration: 1.5 });
        return;
      }
      perform("build", TD_TOWER_TYPES.indexOf(v.buildType), cell);
      if (touch) v.hoverCell = null;
      return;
    }
    if (tower) { audio.sound("click"); setTool({ select: cell }); return; }
    setTool({});
  }, [act, audio, perform, setTool, status]);

  const selectedTower = selectedCell !== null ? active?.towerOn(selectedCell) ?? null : null;
  // A sold tower closes its panel.
  useEffect(() => { if (selectedCell !== null && active && !selectedTower) clearTool(); }, [active, clearTool, selectedCell, selectedTower]);
  const upgradeSelected = useCallback(() => { if (selectedCell !== null) act(perform("upgrade", selectedCell)); }, [act, perform, selectedCell]);
  const sellSelected = useCallback(() => {
    if (selectedCell !== null && act(perform("sell", selectedCell))) setTool({});
  }, [act, perform, selectedCell, setTool]);
  const setTargeting = useCallback((t: TdTargeting) => {
    if (selectedCell !== null) perform("target", selectedCell, TD_TARGETING.indexOf(t));
  }, [perform, selectedCell]);

  // --- keyboard ---
  const keys = useRef({ status, hasTool, startGame, onTogglePause, startWave, selectBuild, triggerAbility, upgradeSelected, sellSelected, clearTool, game: active });
  keys.current = { status, hasTool, startGame, onTogglePause, startWave, selectBuild, triggerAbility, upgradeSelected, sellSelected, clearTool, game: active };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (target?.closest(".ant-modal")) return;
      const k = keys.current;
      audio.unlock();
      if (e.code === "Enter" || e.code === "NumpadEnter" || (e.code === "KeyR" && k.status === "over")) {
        if (k.status === "over") { e.preventDefault(); void k.startGame(); }
        return;
      }
      if (e.code === "Escape") {
        // Escape first closes the open panel / tool, then pauses.
        if (k.hasTool) { e.preventDefault(); k.clearTool(); return; }
        if (isPlaying(k.status)) { e.preventDefault(); k.onTogglePause(); }
        return;
      }
      if (e.code === "KeyP") {
        if (isPlaying(k.status)) { e.preventDefault(); k.onTogglePause(); }
        return;
      }
      if (k.status !== "running" || e.repeat) return;
      if (e.code === "Space") { e.preventDefault(); k.startWave(); return; }
      const tower = KEY_TOWERS[e.code];
      if (tower) { e.preventDefault(); k.selectBuild(tower); return; }
      const ability = KEY_ABILITIES[e.code];
      if (ability) { e.preventDefault(); k.triggerAbility(ability); return; }
      if (e.code === "KeyU") { e.preventDefault(); k.upgradeSelected(); return; }
      if (e.code === "KeyS") { e.preventDefault(); k.sellSelected(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [audio]);

  // --- view ---
  const stats = active?.stats();
  const score = stats?.score ?? 0;
  const isNewRecord = status === "over" && score > 0 && score > best.bestBeforeGame;
  const locked = isPlaying(status) || status === "starting";
  const challenge = prefs.options.mode === "challenge" ? tdChallenge(prefs.options.challengeId) : undefined;
  const startGold = challenge?.gold ?? TD_DIFFICULTY[prefs.options.difficulty].gold;
  const startLives = challenge?.lives ?? TD_DIFFICULTY[prefs.options.difficulty].lives;
  const waveLimit = active ? active.waveLimit : prefs.options.mode === "endless" ? null : challenge?.waves ?? 30;

  useEffect(() => {
    if (save.state === "saved" && save.saved.progression?.leveledUp) audio.sound("victory");
  }, [save, audio]);

  const setup = <TdSetup options={prefs.options} locked={locked} onChange={setOptions} />;
  const soundPanel = <SoundSettingsPanel sound={prefs.sound} onChange={setSound} />;

  const overlay =
    status === "idle" || status === "starting" ? (
      <StartScreen
        setup={setup} best={best.best} starting={status === "starting" || checkingSaved} saved={saved}
        onPlay={() => void startGame()} onContinue={continueSaved} onDiscard={discardSaved}
      />
    ) : status === "paused" ? (
      <PauseScreen sound={soundPanel} autosave={AUTOSAVE_TEXT[autosave]} onResume={onTogglePause} onRestart={confirmRestart} onMenu={toMenu} />
    ) : status === "running" && active?.phase === "victory" && stats ? (
      <VictoryChoice stats={stats} onContinue={() => perform("continue")} onFinish={() => perform("finish")} />
    ) : status === "over" && stats ? (
      <GameOverScreen
        stats={stats} best={best.bestBeforeGame} isNewRecord={isNewRecord} save={save} onRetrySave={retrySave}
        onPlayAgain={() => void startGame()} onMenu={toMenu} onGames={() => navigate("/games")}
      />
    ) : null;

  const next = active?.nextWaveDef();

  return (
    <div className="games-page td-page">
      <GamePageHeader title="Tower Defense — Захист вежі" status={status} />

      <div className="td-layout">
        <div className="td-center">
          <TdHud game={active} startGold={startGold} startLives={startLives} waveLimit={waveLimit} />
          <div className="td-board">
            <TdCanvas
              gameRef={gameRef} viewRef={viewRef} map={map} status={status} now={now} audio={audio}
              onCell={onCell} onCancel={clearTool} onFx={onFx} overlay={overlay}
            />
            {banner && status === "running" && <TdBanner banner={banner} />}
            {aimAbility && status === "running" && (
              <div className="td-hint">🎯 {TD_ABILITY_DEFS[aimAbility].nameUk}: оберіть точку на карті · Esc — скасувати</div>
            )}
          </div>
          <TdControls
            game={active} status={status} soundOn={soundOn}
            onWave={startWave} onPause={onTogglePause} onSpeed={setSpeed} onAuto={setAuto} onRestart={confirmRestart} onSound={toggleSound}
          />
          <AbilityBar game={active} aiming={aimAbility} disabled={status !== "running"} onUse={triggerAbility} />
        </div>

        <aside className="td-side">
          {selectedTower ? (
            <Card size="small" className="game-panel td-panel">
              <TowerInfoPanel
                tower={selectedTower} gold={active?.gold ?? 0} canSell={!active?.challenge?.noSell} disabled={status !== "running"}
                onUpgrade={upgradeSelected} onSell={sellSelected} onTargeting={setTargeting} onClose={clearTool}
              />
            </Card>
          ) : (
            <Card size="small" title="Вежі" className="game-panel td-panel">
              <TowerShop game={active} gold={active?.gold ?? startGold} selected={buildType} disabled={status !== "running"} onSelect={selectBuild} />
              <small className="game-muted td-shop__hint">
                {buildType ? "Клацніть на вільну клітинку · правий клік / Esc — скасувати" : "Оберіть вежу (1–6), потім клітинку на карті"}
              </small>
            </Card>
          )}
          <Card size="small" title="Наступна хвиля" className="game-panel td-panel td-next">
            {next ? (
              <>
                <b>#{next.wave} · {next.label}</b>
                <ul>
                  {next.groups.map((g, i) => (
                    <li key={i}>
                      {g.type === "boss" ? "👑 Бос" : TD_ENEMIES[g.type].nameUk} × {g.count}{g.elite ? " ⭐ еліта" : ""}
                    </li>
                  ))}
                </ul>
              </>
            ) : <span className="game-muted">{active ? "Хвиль більше немає" : "Почніть гру"}</span>}
          </Card>
          <Card size="small" className="game-panel td-panel">
            <div className="game-stat"><span>Score</span><b>{score.toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Best</span><b>{best.best === null ? "…" : Math.max(best.best, score).toLocaleString("uk-UA")}</b></div>
            <div className="game-stat"><span>Боси</span><b>{stats?.bossesKilled ?? 0}</b></div>
            <div className="game-stat"><span>Пропущено</span><b>{stats?.enemiesEscaped ?? 0}</b></div>
            <div className="game-stat"><span>Час гри</span><b>{formatClock(stats?.durationMs ?? 0)}</b></div>
            {active && <small className="game-muted">{AUTOSAVE_TEXT[autosave]}</small>}
          </Card>
        </aside>

        <div className="td-bottom">
          <Card size="small" title="Гра" className="game-panel">{setup}</Card>
          <Card size="small" title={<span><SoundOutlined /> Звук</span>} className="game-panel">{soundPanel}</Card>
          <Card size="small" title="Керування" className="game-panel game-help">
            <ul>
              <li><kbd>1</kbd>–<kbd>6</kbd> — обрати вежу, клік — побудувати</li>
              <li>Клік по вежі — характеристики, <kbd>U</kbd> покращити, <kbd>S</kbd> продати</li>
              <li><kbd>Space</kbd> — наступна хвиля</li>
              <li><kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd> — здібності</li>
              <li><kbd>P</kbd> — пауза, <kbd>Esc</kbd> — закрити панель / пауза</li>
              <li>Телефон: перший дотик — попередній перегляд, другий — побудувати</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
};
