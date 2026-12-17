import { z } from "zod";

/**
 * Games that have a server-side implementation (session + result verification).
 * Adding a new game = add its code here + register a definition in the backend games registry.
 */
export const GameCode = z.enum(["cube-lines", "snake", "minesweeper", "2048", "memory", "space-shooter", "tennis-breakout", "dot-hunter", "sudoku", "simon-says", "pinball", "tower-defense"]);
export type GameCode = z.infer<typeof GameCode>;
