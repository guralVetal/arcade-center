import dotenv from "dotenv";
import path from "node:path";
import { REPO_ROOT } from "./repo-root.js";

// Load the monorepo's root env files, whatever the working directory (turbo runs each app from
// its own folder). Nothing is overridden: variables already set (e.g. by docker-compose) win,
// then .env.local (per-machine overrides for running natively), then .env.
// Missing files are skipped, e.g. in the production image, which has neither.
dotenv.config({ path: [path.join(REPO_ROOT, ".env.local"), path.join(REPO_ROOT, ".env")] });
