import { OpenAPIRegistry, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { ApiErrorSchema } from "@pkg/shared";

// Must run before any `.openapi(...)` call elsewhere.
extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
  description: "Firebase ID token issued to a signed-in user.",
});

export const ApiErrorRef = registry.register("ApiError", ApiErrorSchema);
