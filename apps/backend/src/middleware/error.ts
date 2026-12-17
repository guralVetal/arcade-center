import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/http-errors.js";

export function errorMiddleware(isProd: boolean): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: { code: "BAD_REQUEST", message: "Validation failed", details: isProd ? undefined : err.issues },
      });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, details: isProd ? undefined : err.details },
      });
      return;
    }
    console.error("[unhandled]", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
  };
}
