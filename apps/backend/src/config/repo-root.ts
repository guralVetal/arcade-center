import path from "node:path";
import { fileURLToPath } from "node:url";

// This file sits at <app>/src/config/ in dev and <app>/dist/config/ when built:
// config -> src|dist -> backend -> apps -> monorepo root.
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
