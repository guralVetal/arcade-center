import express from "express";
import path from "node:path";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import type admin from "firebase-admin";
import type { Db } from "@pkg/db";
import type { AppEnv } from "./config/env.js";

import { authMiddleware } from "./middleware/auth.js";
import { errorMiddleware } from "./middleware/error.js";
import { swaggerSpec } from "./docs/swagger.js";

import { exchangeRouter }    from "./modules/exchange/router.js";
import { weatherRouter, radarTileRouter } from "./modules/weather/router.js";
import { weatherService }    from "./modules/weather/service.js";
import { financeRouter }     from "./modules/finance/router.js";
import { financeService }    from "./modules/finance/service.js";
import { oilRouter }         from "./modules/oil/router.js";
import { oilService }        from "./modules/oil/service.js";
import { exchangersRouter }  from "./modules/exchangers/router.js";
import { exchangersService } from "./modules/exchangers/service.js";
import { userRouter }        from "./modules/user/router.js";
import { userService }       from "./modules/user/service.js";
import { authEventsRouter }  from "./modules/auth/router.js";
import { authService }       from "./modules/auth/service.js";
import { adminUsersRouter }  from "./modules/admin/users-router.js";
import { adminUsersService } from "./modules/admin/users-service.js";
import { adminAuditRouter }  from "./modules/admin/audit-router.js";
import { adminAuditService } from "./modules/admin/audit-service.js";
import { gamesRouter }       from "./modules/games/router.js";
import { sudokuDailyService, sudokuRouter } from "./modules/games/sudoku-daily.js";
import { gamesService }      from "./modules/games/service.js";
import { profileRouter, avatarPresetsRouter } from "./modules/profile/router.js";
import { profileService }    from "./modules/profile/service.js";
import { requireRole, requireActive } from "./middleware/require-role.js";

export interface AppDeps {
  env: AppEnv;
  db: Db;
  firebase: admin.app.App;
}

export function buildApp(deps: AppDeps) {
  const app = express();
  app.use(cors());
  // Game results carry a replay log; give them a larger body limit (registered first, so the
  // default parser below sees the body as already parsed).
  app.use("/api/games", express.json({ limit: "2mb" }));
  app.use(express.json());

  // Unauthenticated
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.get("/api-docs.json", (_req, res) => res.json(swaggerSpec));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));
  // Public — built-in avatar pictures are loaded by <img> tags (no auth header).
  app.use("/api/avatars/presets", avatarPresetsRouter());

  // Login event capture is intentionally public — failed sign-ins have no token.
  app.use("/api/auth", authEventsRouter(authService(deps.db)));

  // Public — Leaflet img tags don't carry Authorization headers, and tiles are public weather imagery.
  app.use("/api/weather/radar-tile", radarTileRouter(weatherService(deps.env)));

  const auth = authMiddleware(deps.firebase);

  app.use("/api/exchange",         auth, exchangeRouter());
  app.use("/api/weather",          auth, weatherRouter(weatherService(deps.env)));
  app.use("/api/finance",          auth, financeRouter(financeService(deps.env)));
  app.use("/api/oil",              auth, oilRouter(oilService(deps.db)));
  app.use("/api/exchangers_lviv",  auth, exchangersRouter(exchangersService(deps.db)));
  app.use("/api/user",             auth, userRouter(userService(deps.db, deps.firebase, deps.env.ADMIN_EMAIL)));
  app.use("/api/games",            auth, requireActive, gamesRouter(gamesService(deps.db), { sudoku: sudokuRouter(sudokuDailyService(deps.db)) }));
  app.use("/api/profile",          auth, requireActive, profileRouter(profileService(deps.db)));

  const onlyAdmin = requireRole("admin");
  const adminGate: express.RequestHandler[] = [auth, requireActive, onlyAdmin];
  app.use("/api/admin/users", ...adminGate, adminUsersRouter(adminUsersService(deps.db, deps.firebase)));
  app.use("/api/admin",       ...adminGate, adminAuditRouter(adminAuditService(deps.db)));

  app.use(errorMiddleware(deps.env.NODE_ENV === "production"));
  return app;
}
