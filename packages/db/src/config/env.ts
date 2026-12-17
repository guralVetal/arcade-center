import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Walk up from this file to monorepo root: src/config -> src -> packages/db -> packages -> root
// Already-set variables win, then .env.local (per-machine overrides), then .env.
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
dotenv.config({ path: [path.join(root, ".env.local"), path.join(root, ".env")] });

const Env = z.object({
  DB_HOST: z.string().default("localhost"),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),
  ADMIN_EMAIL: z.string().email().optional(),
});

export const env = Env.parse(process.env);

export const dbConfig = {
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
};
