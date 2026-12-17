import { RequestHandler } from "express";
import admin from "firebase-admin";
import { UnauthorizedError } from "../lib/http-errors.js";

export function authMiddleware(firebase: admin.app.App): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return next(new UnauthorizedError("MISSING_TOKEN", "No token provided"));
    }
    const token = header.slice("Bearer ".length);
    try {
      const decoded = await firebase.auth().verifyIdToken(token);
      req.user = {
        ...decoded,
        role: typeof decoded.role === "string" ? decoded.role : "user",
        blocked: decoded.blocked === true,
      };
      next();
    } catch {
      next(new UnauthorizedError("INVALID_TOKEN", "Invalid or expired token"));
    }
  };
}
