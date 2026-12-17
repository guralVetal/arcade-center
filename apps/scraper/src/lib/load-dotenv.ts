import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// This file sits two levels inside the app (src/<dir>/ in dev, dist/<dir>/ when built):
// <dir> -> src|dist -> app -> apps -> monorepo root.
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

// Load the monorepo's root env files, whatever the working directory (turbo runs each app from
// its own folder). Nothing is overridden: variables already set (e.g. by docker-compose) win,
// then .env.local (per-machine overrides for running natively), then .env.
// Missing files are skipped, e.g. in the production image, which has neither.
dotenv.config({ path: [path.join(REPO_ROOT, ".env.local"), path.join(REPO_ROOT, ".env")] });
