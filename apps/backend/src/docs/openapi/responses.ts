import type { ZodTypeAny } from "zod";
import type { ResponseConfig } from "@asteasolutions/zod-to-openapi";
import { ApiErrorRef } from "./registry.js";

export const jsonResponse = (
  schema: ZodTypeAny,
  description: string,
): ResponseConfig => ({
  description,
  content: { "application/json": { schema } },
});

type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 500 | 502;

const errorDescriptions: Record<HttpErrorStatus, string> = {
  400: "Validation or input error",
  401: "Missing or invalid auth token",
  403: "Authenticated but not allowed",
  404: "Resource not found",
  409: "Conflict with the current state (e.g. already submitted)",
  500: "Internal server error",
  502: "Upstream provider error",
};

export const errorResponses = (
  ...codes: HttpErrorStatus[]
): Record<string, ResponseConfig> =>
  Object.fromEntries(
    codes.map((code) => [
      String(code),
      {
        description: errorDescriptions[code],
        content: { "application/json": { schema: ApiErrorRef } },
      },
    ]),
  );
