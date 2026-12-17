import type { ErrorCode } from "@pkg/shared";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}
export class BadRequestError extends AppError {
  constructor(code: ErrorCode, message: string, details?: unknown) { super(400, code, message, details); }
}
export class UnauthorizedError extends AppError {
  constructor(code: "MISSING_TOKEN" | "INVALID_TOKEN", message: string) { super(401, code, message); }
}
export class ForbiddenError extends AppError {
  constructor(code: "FORBIDDEN" | "BLOCKED", message: string) { super(403, code, message); }
}
export class NotFoundError extends AppError {
  constructor(message = "Not found") { super(404, "NOT_FOUND", message); }
}
export class UpstreamError extends AppError {
  constructor(message: string, details?: unknown) { super(502, "UPSTREAM_ERROR", message, details); }
}
export class ScraperError extends AppError {
  constructor(message: string, details?: unknown) { super(500, "SCRAPER_ERROR", message, details); }
}
export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) { super(409, "CONFLICT", message, details); }
}
