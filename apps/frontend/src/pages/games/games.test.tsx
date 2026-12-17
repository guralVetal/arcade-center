import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import { Game2048, MEMORY_CONFIG, MEMORY_LEVELS, MemoryGame, MinesweeperGame, SnakeGame, CubeLinesGame } from "@pkg/shared";
import { Board2048 } from "../../components/games/g2048/Board2048.js";
import { MemoryBoard, comboMessage } from "../../components/games/memory/MemoryBoard.js";
import { MinesweeperBoard } from "../../components/games/minesweeper/MinesweeperBoard.js";
import { SnakeBoard } from "../../components/games/snake/SnakeBoard.js";
import { store } from "../../store/index.js";
import { GamesCatalogPage } from "./catalog.js";
import { CubeLinesBoard } from "../../components/games/cube-lines/CubeLinesBoard.js";
import { gamesCatalog, rankedGames } from "../../games/registry.js";

beforeAll(() => {
  // antd's responsive helpers need matchMedia in jsdom.
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

describe("games catalog", () => {
  it("lists every game with its availability", () => {
    render(
      <Provider store={store}>
        <MemoryRouter><GamesCatalogPage /></MemoryRouter>
      </Provider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Ігри" })).toBeInTheDocument();
    const cubeLines = screen.getByRole("heading", { name: "CubeLines" }).closest(".game-card") as HTMLElement;
    expect(within(cubeLines).getByText("Доступна")).toBeInTheDocument();
    expect(within(cubeLines).getByRole("button", { name: /Грати/ })).toBeEnabled();
    expect(screen.queryAllByText("Незабаром")).toHaveLength(gamesCatalog.filter((g) => g.status === "soon").length);
    const snake = screen.getByRole("heading", { name: "Snake" }).closest(".game-card") as HTMLElement;
    expect(within(snake).getByText("Доступна")).toBeInTheDocument();
  });

  it("only offers rankings for games the backend knows", () => {
    expect(rankedGames.map((g) => g.serverCode)).toEqual(["cube-lines", "snake", "minesweeper", "2048", "memory", "space-shooter", "tennis-breakout", "dot-hunter", "sudoku", "simon-says", "pinball", "tower-defense"]);
  });

  it("lists Tower Defense as available with its route, modes, difficulties, rankings and profile identity", () => {
    const td = gamesCatalog.find((g) => g.code === "tower-defense")!;
    expect(td).toMatchObject({ title: "Tower Defense", status: "available", path: "/games/tower-defense", serverCode: "tower-defense" });
    expect(td.description).toContain("Побудуй оборону, зупини хвилі ворогів і захисти свою базу!");
    expect(td.difficulties!.map((d) => [d.value, d.label])).toEqual([[1, "Easy"], [2, "Normal"], [3, "Hard"]]);
    expect(td.modes!.map((m) => m.value)).toEqual(["classic", "endless", "challenge"]);
    expect(td.leaderboardRankings!.map((r) => r.value)).toEqual(["", "maxWave"]);
    expect(td.profile).toMatchObject({ icon: "🏰" });
    expect(td.profile!.stats.map((s) => s.key)).toEqual(expect.arrayContaining(["wins", "maxWave", "bestScore", "enemiesKilled", "bossesKilled", "averageWaves"]));
    expect(td.StatsSection).toBeDefined();
  });

  it("lists Pinball as available with its route, five tables, three modes, rankings and profile identity", () => {
    const pinball = gamesCatalog.find((g) => g.code === "pinball")!;
    expect(pinball).toMatchObject({ title: "Pinball", status: "available", path: "/games/pinball", serverCode: "pinball" });
    expect(pinball.difficulties!.map((d) => d.label)).toEqual(["Neon City", "Space Adventure", "Wild West", "Cyber Arena", "Treasure Island"]);
    expect(pinball.modes!.map((m) => m.value)).toEqual(["classic", "timeAttack", "mission"]);
    expect(pinball.profile).toMatchObject({ icon: "🕹️" });
    expect(pinball.profile!.stats.map((s) => s.key)).toEqual(expect.arrayContaining(["bumpersHit", "rampsCompleted", "missionsCompleted", "maxComboChain", "extraBalls"]));
    // Different tables are never compared: the leaderboard is always per table.
    expect(pinball.leaderboardPerDifficulty).toMatchObject({ defaultDifficulty: 1 });
    expect(pinball.leaderboardRankings!.map((r) => r.value)).toEqual(["", "maxComboChain", "missionsCompleted"]);
    expect(pinball.StatsSection).toBeDefined();
  });

  it("lists Simon Says as available with its route, five difficulties, modes and profile identity", () => {
    const simon = gamesCatalog.find((g) => g.code === "simon-says")!;
    expect(simon).toMatchObject({ title: "Simon Says", status: "available", path: "/games/simon-says", serverCode: "simon-says" });
    expect(simon.difficulties!.map((d) => d.label)).toEqual(["1 · Beginner", "2 · Easy", "3 · Medium", "4 · Hard", "5 · Expert"]);
    expect(simon.modes!.map((m) => m.value)).toEqual(["classic", "timeAttack", "survival", "reverse"]);
    expect(simon.profile).toMatchObject({ icon: "🎵" });
    expect(simon.profile!.stats.map((s) => s.key)).toEqual(expect.arrayContaining(["maxSequence", "avgReactionMs", "fastestReactionMs", "maxCombo", "mistakes"]));
    expect(simon.leaderboardColumns!.map((c) => c.key)).toContain("maxSequence");
    // Results of different difficulties are not forced together: "all levels" stays optional.
    expect(simon.leaderboardPerDifficulty).toBeUndefined();
    expect(simon.StatsSection).toBeDefined();
  });

  it("lists Sudoku as available with its route, five difficulties, modes and profile identity", () => {
    const sdk = gamesCatalog.find((g) => g.code === "sudoku")!;
    expect(sdk).toMatchObject({ title: "Sudoku", status: "available", path: "/games/sudoku", serverCode: "sudoku" });
    expect(sdk.difficulties!.map((d) => d.label)).toEqual(["1 · Beginner", "2 · Easy", "3 · Medium", "4 · Hard", "5 · Expert"]);
    expect(sdk.modes!.map((m) => m.value)).toEqual(["classic", "daily"]);
    expect(sdk.profile).toMatchObject({ icon: "🔢" });
    expect(sdk.leaderboardColumns!.map((c) => c.key)).toContain("bestTime");
    expect(sdk.StatsSection).toBeDefined();
  });

  it("lists DotHunter (dot-hunter) as available with its route, difficulties and profile identity", () => {
    const pm = gamesCatalog.find((g) => g.code === "dot-hunter")!;
    expect(pm).toMatchObject({ title: "DotHunter", status: "available", path: "/games/dot-hunter", serverCode: "dot-hunter" });
    expect(pm.difficulties!.map((d) => d.label)).toEqual(["Easy", "Normal", "Hard"]);
    expect(pm.modes).toBeUndefined();
    expect(pm.profile).toMatchObject({ icon: "🟡" });
    expect(pm.leaderboardColumns!.map((c) => c.key)).toContain("maxLevelsCompleted");
    expect(pm.StatsSection).toBeDefined();
  });

  it("lists Tennis Breakout as available with its route, difficulties, modes and profile identity", () => {
    const tb = gamesCatalog.find((g) => g.code === "tennis-breakout")!;
    expect(tb).toMatchObject({ title: "Tennis Breakout", status: "available", path: "/games/tennis-breakout", serverCode: "tennis-breakout" });
    expect(tb.difficulties!.map((d) => d.label)).toEqual(["Easy", "Normal", "Hard"]);
    expect(tb.modes!.map((m) => m.value)).toEqual(["classic", "endless"]);
    expect(tb.profile).toMatchObject({ icon: "🎾" });
    expect(tb.StatsSection).toBeDefined();
  });

  it("lists Space Shooter as the sixth available game with modes, levels and a profile identity", () => {
    const ss = gamesCatalog.find((g) => g.code === "space-shooter")!;
    expect(ss).toMatchObject({ title: "Space Shooter", status: "available", path: "/games/space-shooter", serverCode: "space-shooter" });
    expect(ss.difficulties!.map((d) => d.label)).toEqual(["1 · Beginner", "2 · Easy", "3 · Medium", "4 · Hard", "5 · Expert"]);
    expect(ss.modes!.map((m) => m.value)).toEqual(["classic", "survival"]);
    expect(ss.profile).toMatchObject({ icon: "🚀" });
    expect(ss.StatsSection).toBeDefined();
  });

  it("lists Memory Game as available with its route, themes and per-level leaderboard", () => {
    const memory = gamesCatalog.find((g) => g.code === "memory")!;
    expect(memory).toMatchObject({ title: "Memory Game", status: "available", path: "/games/memory", serverCode: "memory" });
    expect(memory.difficulties).toHaveLength(5);
    expect(memory.themes!.length).toBeGreaterThanOrEqual(5);
    expect(memory.leaderboardPerDifficulty).toBeDefined();
  });
});

describe("CubeLinesBoard", () => {
  it("renders a 10×20 field with the active piece and its ghost", () => {
    const game = new CubeLinesGame({ seed: 1, startLevel: 1, autoLevel: true });
    const { container } = render(<CubeLinesBoard game={game} />);
    expect(container.querySelectorAll(".cube-lines-cell")).toHaveLength(200);
    expect(container.querySelectorAll(".cube-lines-mino:not(.cube-lines-mino--ghost)")).toHaveLength(4);
    expect(container.querySelectorAll(".cube-lines-mino--ghost")).toHaveLength(4);
  });

  it("shows locked pieces after a hard drop", () => {
    const game = new CubeLinesGame({ seed: 1, startLevel: 1, autoLevel: true });
    game.input("hard", 0);
    const { container } = render(<CubeLinesBoard game={game} />);
    expect(container.querySelectorAll(".cube-lines-cell--filled")).toHaveLength(4);
  });
});

describe("SnakeBoard", () => {
  it("renders the snake, food and steers by swipe", () => {
    const game = new SnakeGame({ seed: 3, startLevel: 1, autoLevel: true, mode: "classic" });
    const onSwipe = vi.fn();
    const { container } = render(<SnakeBoard game={game} gameKey="g" running onSwipe={onSwipe} />);
    expect(container.querySelectorAll(".snake-seg")).toHaveLength(3);
    expect(container.querySelectorAll(".snake-seg--head.snake-seg--right")).toHaveLength(1);
    expect(container.querySelectorAll(".snake-food")).toHaveLength(1);
    const board = container.querySelector(".snake-board")!;
    board.dispatchEvent(Object.assign(new MouseEvent("pointerdown", { bubbles: true, clientX: 100, clientY: 100 }), { pointerId: 1 }));
    board.dispatchEvent(Object.assign(new MouseEvent("pointerup", { bubbles: true, clientX: 100, clientY: 20 }), { pointerId: 1 }));
    expect(onSwipe).toHaveBeenCalledWith("up");
  });
});

describe("MinesweeperBoard", () => {
  const pointer = (el: Element, type: string, extra: Record<string, unknown> = {}) =>
    el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0, ...extra }), { pointerType: "mouse", pointerId: 1 }));

  it("renders every cell and maps clicks to actions", () => {
    const game = new MinesweeperGame({ seed: 1, difficulty: 1, questionMarks: true, mode: "classic" });
    const onAction = vi.fn();
    const { container } = render(
      <MinesweeperBoard game={game} rows={9} cols={9} active concealed={false} inputMode="open" zoom={1} onAction={onAction} />,
    );
    expect(container.querySelectorAll(".ms-cell")).toHaveLength(81);
    const cell = container.querySelector("[data-cell=\"40\"] .ms-cell")!;
    pointer(cell, "pointerdown");
    pointer(cell, "pointerup");
    expect(onAction).toHaveBeenLastCalledWith("reveal", 40);
    cell.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(onAction).toHaveBeenLastCalledWith("flag", 40);
  });

  it("flag mode flags on click; inactive boards ignore input", () => {
    const game = new MinesweeperGame({ seed: 1, difficulty: 1, questionMarks: true, mode: "classic" });
    const onAction = vi.fn();
    const { container, rerender } = render(
      <MinesweeperBoard game={game} rows={9} cols={9} active concealed={false} inputMode="flag" zoom={1} onAction={onAction} />,
    );
    const cell = container.querySelector("[data-cell=\"3\"] .ms-cell")!;
    pointer(cell, "pointerdown");
    pointer(cell, "pointerup");
    expect(onAction).toHaveBeenLastCalledWith("flag", 3);
    onAction.mockClear();
    rerender(<MinesweeperBoard game={game} rows={9} cols={9} active={false} concealed inputMode="open" zoom={1} onAction={onAction} />);
    pointer(cell, "pointerdown");
    pointer(cell, "pointerup");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("shows numbers, mines, the exploded mine and wrong flags after a loss", () => {
    const game = new MinesweeperGame({ seed: 3, difficulty: 1, questionMarks: true, mode: "classic" });
    game.input("reveal", 40, 0);
    const safe = Array.from(game.mines!).findIndex((m, i) => m === 0 && game.state[i] === 0);
    game.input("flag", safe, 10);
    const mine = Array.from(game.mines!).findIndex((m) => m === 1);
    game.input("reveal", mine, 20);
    const { container } = render(
      <MinesweeperBoard game={game} rows={9} cols={9} active={false} concealed={false} inputMode="open" zoom={1} onAction={() => {}} />,
    );
    expect(container.querySelectorAll(".ms-cell--exploded")).toHaveLength(1);
    expect(container.querySelectorAll(".ms-cell--mine")).toHaveLength(9);
    expect(container.querySelectorAll(".ms-cell--wrong-flag")).toHaveLength(1);
    expect(container.querySelector(".ms-cell[data-n]")).not.toBeNull();
  });
});

describe("Board2048", () => {
  it("renders the grid, tiles and animation classes after a move; swipes map to directions", () => {
    const game = new Game2048({ seed: 4, difficulty: 2, continueAfterWin: true, mode: "classic" });
    game.board = [2, 2, 0, 0, 4, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0];
    game.input("left", 0);
    const onMove = vi.fn();
    const { container } = render(<Board2048 game={game} size={4} active concealed={false} onMove={onMove} />);
    expect(container.querySelectorAll(".g2048-cell")).toHaveLength(16);
    expect(container.querySelectorAll(".g2048-tile:not(.g2048-tile--ghost)")).toHaveLength(3); // 4, 8, spawned
    expect(container.querySelectorAll(".g2048-tile--merged")).toHaveLength(2);
    expect(container.querySelectorAll(".g2048-tile--ghost")).toHaveLength(2);
    expect(container.querySelectorAll(".g2048-tile--new")).toHaveLength(1);
    expect(container.querySelector(".g2048-points")?.textContent).toBe("+12");
    const board = container.querySelector(".g2048-board")!;
    board.dispatchEvent(Object.assign(new MouseEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 50 }), { pointerId: 1 }));
    board.dispatchEvent(Object.assign(new MouseEvent("pointerup", { bubbles: true, clientX: 150, clientY: 60 }), { pointerId: 1 }));
    expect(onMove).toHaveBeenCalledWith("right");
  });

  it("hides tiles while paused and shows the hint arrow", () => {
    const game = new Game2048({ seed: 4, difficulty: 1, continueAfterWin: true, mode: "classic" });
    game.input("hint", 0);
    const { container, rerender } = render(<Board2048 game={game} size={3} active concealed={false} onMove={() => {}} />);
    expect(container.querySelector(".g2048-hint")).not.toBeNull();
    rerender(<Board2048 game={game} size={3} active={false} concealed onMove={() => {}} />);
    expect(container.querySelectorAll(".g2048-tile")).toHaveLength(0);
  });
});

describe("MemoryBoard", () => {
  const twins = (g: MemoryGame) => {
    const a = g.cards[0]!;
    return [a.id, g.cards.find((c) => c.pairId === a.pairId && c.id !== a.id)!.id] as const;
  };
  const strangers = (g: MemoryGame) => {
    const a = g.cards.find((c) => c.state === "down")!;
    return [a.id, g.cards.find((c) => c.state === "down" && c.pairId !== a.pairId)!.id] as const;
  };
  const board = (g: MemoryGame | null, props: Partial<Parameters<typeof MemoryBoard>[0]> = {}) => (
    <MemoryBoard game={g} rows={g?.rows ?? 3} cols={g?.cols ?? 4} active concealed={false} onFlip={() => {}} {...props} />
  );

  it.each(MEMORY_LEVELS)("level $level renders $rows×$cols face-down cards", (l) => {
    const game = new MemoryGame({ seed: 1, difficulty: l.level, theme: "animals", mode: "classic" });
    const { container } = render(board(game));
    expect(container.querySelectorAll(".mem-card")).toHaveLength(l.rows * l.cols);
    expect(container.querySelectorAll(".mem-card--down")).toHaveLength(l.pairs * 2);
  });

  it("shows a preview of closed cards before the game starts", () => {
    const { container } = render(board(null));
    expect(container.querySelectorAll(".mem-card--down")).toHaveLength(12);
    expect(container.querySelector(".mem-card__front")!.textContent).toBe("");
  });

  it("clicks flip cards; open, matched and mismatched cards get their states", () => {
    const game = new MemoryGame({ seed: 1, difficulty: 1, theme: "fruits", mode: "classic" });
    const onFlip = vi.fn();
    const { container, rerender } = render(board(game, { onFlip }));
    const cell = (i: number) => container.querySelector(`[data-cell="${i}"]`) as HTMLElement;
    const [a, b] = twins(game);
    cell(a).click();
    expect(onFlip).toHaveBeenCalledWith(a);
    game.input("flip", a, 0);
    game.input("flip", b, 100);
    const [c, d] = strangers(game);
    game.input("flip", c, 200);
    game.input("flip", d, 300);
    rerender(board(game, { onFlip }));
    expect(container.querySelectorAll(".mem-card--matched")).toHaveLength(2);
    expect(cell(a).className).toContain("mem-card--fresh");
    expect(cell(a).getAttribute("aria-label")).toContain(game.cards[a]!.symbol[1]);
    expect(container.querySelectorAll(".mem-card--miss.mem-card--up")).toHaveLength(2);
    expect(cell(c).querySelector(".mem-card__front")!.textContent).toBe(game.cards[c]!.symbol[0]);
    // After the delay the mismatched pair is face down again.
    game.advance(300 + MEMORY_CONFIG.mismatchDelayMs);
    rerender(board(game, { onFlip }));
    expect(container.querySelectorAll(".mem-card--up")).toHaveLength(0);
    expect(container.querySelectorAll(".mem-card--miss")).toHaveLength(0);
  });

  it("a hint shows every card; a paused board hides unfound cards and ignores clicks", () => {
    const game = new MemoryGame({ seed: 2, difficulty: 2, theme: "symbols", mode: "classic" });
    const [a, b] = twins(game);
    game.input("flip", a, 0);
    game.input("flip", b, 100);
    game.input("hint", 0, 200);
    const onFlip = vi.fn();
    const { container, rerender } = render(board(game, { onFlip }));
    expect(container.querySelectorAll(".mem-card--down")).toHaveLength(0);
    expect(container.querySelector(".mem-board--hint")).not.toBeNull();
    rerender(board(game, { onFlip, active: false, concealed: true }));
    expect(container.querySelectorAll(".mem-card--down")).toHaveLength(14);
    expect(container.querySelectorAll(".mem-card--matched")).toHaveLength(2);
    const hidden = container.querySelector(".mem-card--down") as HTMLElement;
    expect(hidden.querySelector(".mem-card__front")!.textContent).toBe("");
    hidden.click();
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("announces combos and celebrates a win", () => {
    expect([1, 2, 3, 4, 5, 8].map(comboMessage)).toEqual([null, "Nice!", "Great!", "Excellent!", "Perfect Combo!", "Perfect Combo!"]);
    const game = new MemoryGame({ seed: 3, difficulty: 1, theme: "emojis", mode: "practice" });
    let t = 0;
    const find = () => {
      const a = game.cards.find((c) => c.state === "down")!;
      const twin = game.cards.find((c) => c.pairId === a.pairId && c.id !== a.id)!;
      game.input("flip", a.id, (t += 100));
      game.input("flip", twin.id, (t += 100));
    };
    find(); find();
    const { container, rerender } = render(board(game));
    expect(container.querySelector(".mem-combo")!.textContent).toContain("Nice!");
    expect(container.querySelector(".mem-combo")!.textContent).toContain("+125");
    while (!game.over) find();
    rerender(board(game, { active: false }));
    expect(container.querySelector(".mem-board--won")).not.toBeNull();
    expect(container.querySelectorAll(".mem-card--matched")).toHaveLength(12);
  });
});
