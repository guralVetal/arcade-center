import { Router, type Request } from "express";
import {
  AVATAR_PRESET_CODES,
  ProfileActivityQuery,
  ProfileOverviewQuery,
  SetAvatarPresetInput,
  avatarPresetSvg,
  type AvatarPreset,
} from "@pkg/shared";
import { NotFoundError, UnauthorizedError } from "../../lib/http-errors.js";
import type { ProfileService } from "./service.js";
import "./openapi.js";

const emailOf = (req: Request): string => {
  const email = req.user?.email;
  if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
  return email;
};

/**
 * Mounted at /api/profile behind auth. There is deliberately no user id parameter: every route
 * returns the caller's own profile, resolved from the verified token.
 */
export function profileRouter(svc: ProfileService): Router {
  const r = Router();

  r.get("/overview", async (req, res, next) => {
    try {
      const q = ProfileOverviewQuery.parse(req.query);
      res.json(await svc.overview(emailOf(req), q.tz));
    } catch (e) { next(e); }
  });

  r.get("/achievements", async (req, res, next) => {
    try {
      res.json(await svc.achievements(emailOf(req)));
    } catch (e) { next(e); }
  });

  r.get("/activity", async (req, res, next) => {
    try {
      const q = ProfileActivityQuery.parse(req.query);
      res.json(await svc.activity(emailOf(req), q.page, q.limit, q.game));
    } catch (e) { next(e); }
  });

  r.get("/progress", async (req, res, next) => {
    try {
      res.json(await svc.progress(emailOf(req)));
    } catch (e) { next(e); }
  });

  r.put("/avatar", async (req, res, next) => {
    try {
      res.json(await svc.setAvatarPreset(emailOf(req), SetAvatarPresetInput.parse(req.body)));
    } catch (e) { next(e); }
  });

  return r;
}

/** Public SVGs of the built-in avatars (img tags carry no auth header). */
export function avatarPresetsRouter(): Router {
  const r = Router();
  r.get("/:file", (req, res, next) => {
    const code = /^([a-z]+)\.svg$/.exec(req.params.file ?? "")?.[1];
    if (!code || !(AVATAR_PRESET_CODES as string[]).includes(code)) return next(new NotFoundError("Unknown avatar"));
    res.type("image/svg+xml").set("Cache-Control", "public, max-age=86400").send(avatarPresetSvg(code as AvatarPreset));
  });
  return r;
}
