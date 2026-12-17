import { RequestHandler } from "express";
import { ForbiddenError, UnauthorizedError } from "../lib/http-errors.js";

export function requireRole(expected: string): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError("INVALID_TOKEN", "No user on request"));
    if (req.user.role !== expected) {
      return next(new ForbiddenError("FORBIDDEN", "Insufficient role"));
    }
    next();
  };
}

export const requireActive: RequestHandler = (req, _res, next) => {
  if (req.user?.blocked === true) {
    return next(new ForbiddenError("BLOCKED", "Account is blocked"));
  }
  next();
};
