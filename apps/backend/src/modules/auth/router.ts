import { Router } from "express";
import { LoginEventInput } from "@pkg/shared";
import type { AuthService } from "./service.js";
import "./openapi.js";

export function authEventsRouter(svc: AuthService): Router {
  const r = Router();

  r.post("/login-event", async (req, res, next) => {
    try {
      const body = LoginEventInput.parse(req.body);
      await svc.recordLogin({
        email: body.email,
        success: body.success,
        reason: body.reason,
        ip: req.ip,
        userAgent: req.headers["user-agent"],
      });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  return r;
}
