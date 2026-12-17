import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import type { OpenAPIObject } from "openapi3-ts/oas30";
import { registry } from "./openapi/registry.js";

// Module side-effect imports — each registers its paths against `registry`.
import "../modules/exchange/openapi.js";
import "../modules/weather/openapi.js";
import "../modules/finance/openapi.js";
import "../modules/oil/openapi.js";
import "../modules/exchangers/openapi.js";
import "../modules/user/openapi.js";
import "../modules/profile/openapi.js";
import "../modules/auth/openapi.js";
import "../modules/admin/users-openapi.js";
import "../modules/admin/audit-openapi.js";
import "../modules/games/openapi.js";

export const swaggerSpec: OpenAPIObject = new OpenApiGeneratorV3(registry.definitions).generateDocument({
  openapi: "3.0.0",
  info: {
    title: "my-mono-app API",
    version: "0.1.0",
    description: "Currency / Weather / Oil / Crypto / User / Games API",
  },
  servers: [{ url: "/api" }],
});
