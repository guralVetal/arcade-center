import { z } from "zod";

export const ErrorCode = z.enum([
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "MISSING_TOKEN",
  "INVALID_TOKEN",
  "FORBIDDEN",
  "CONFLICT",
  "BLOCKED",
  "NOT_FOUND",
  "UPSTREAM_ERROR",
  "SCRAPER_ERROR",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
