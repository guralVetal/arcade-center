import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  // Point at compiled dist/, not src/. Drizzle-kit 0.24.2's esbuild-register loader runs in CJS
  // mode and can't rewrite `.js` suffixes back to `.ts`, which breaks any cross-schema import
  // (e.g. users.ts importing roles.js). The compiled `dist/schema/*.js` files have real `.js`
  // siblings, so cross-imports resolve. Run `pnpm --filter @pkg/db build` before generate.
  schema: "./dist/schema/index.js",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER ?? "postgres",
    password: process.env.DB_PASSWORD ?? "postgres",
    database: process.env.DB_NAME ?? "currencydb",
    ssl: false,
  },
});
