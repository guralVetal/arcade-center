import { Router } from "express";
import { z } from "zod";
import {
  AdminBlockPatch,
  AdminRolePatch,
  AdminUserPatch,
  AdminUsersListQuery,
} from "@pkg/shared";
import { BadRequestError, NotFoundError, UnauthorizedError } from "../../lib/http-errors.js";
import type { AdminUsersService } from "./users-service.js";
import "./users-openapi.js";

const IdParam = z.object({ id: z.coerce.number().int().positive() });

export function adminUsersRouter(svc: AdminUsersService): Router {
  const r = Router();

  const actorEmail = (req: { user?: { email?: string } }): string => {
    const email = req.user?.email;
    if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email on actor");
    return email;
  };

  r.get("/", async (req, res, next) => {
    try {
      const q = AdminUsersListQuery.parse(req.query);
      res.json(await svc.list(q));
    } catch (e) { next(e); }
  });

  r.get("/:id", async (req, res, next) => {
    try {
      const { id } = IdParam.parse(req.params);
      const row = await svc.byId(id);
      if (!row) throw new NotFoundError("User not found");
      res.json(row);
    } catch (e) { next(e); }
  });

  r.patch("/:id", async (req, res, next) => {
    try {
      const { id } = IdParam.parse(req.params);
      const patch = AdminUserPatch.parse(req.body);
      res.json(await svc.updateProfile(actorEmail(req), id, patch));
    } catch (e) { next(e); }
  });

  r.patch("/:id/role", async (req, res, next) => {
    try {
      const { id } = IdParam.parse(req.params);
      const { roleCode } = AdminRolePatch.parse(req.body);
      res.json(await svc.setRole(actorEmail(req), id, roleCode));
    } catch (e) { next(e); }
  });

  r.patch("/:id/block", async (req, res, next) => {
    try {
      const { id } = IdParam.parse(req.params);
      const body = AdminBlockPatch.parse(req.body);
      if (body.blocked && !body.reason) {
        throw new BadRequestError("BAD_REQUEST", "reason is required when blocking");
      }
      res.json(await svc.setBlocked(actorEmail(req), id, body.blocked, body.reason ?? null));
    } catch (e) { next(e); }
  });

  return r;
}
