import { z } from "zod";
import {
  AdminUsersListQuery,
  AdminUserPatch,
  AdminRolePatch,
  AdminBlockPatch,
  UserRowSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["admin/users"];
const security = [{ bearerAuth: [] }];

const IdParam = z.object({ id: z.coerce.number().int().positive() });

const PaginatedUsersSchema = z.object({
  rows: z.array(UserRowSchema),
  total: z.number().int().nonnegative(),
});

registry.registerPath({
  method: "get",
  path: "/admin/users",
  tags,
  security,
  summary: "Paginated list of users (admin only)",
  request: { query: AdminUsersListQuery },
  responses: {
    200: jsonResponse(PaginatedUsersSchema, "Page of users matching the filter"),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: "get",
  path: "/admin/users/{id}",
  tags,
  security,
  summary: "Fetch a single user by id (admin only)",
  request: { params: IdParam },
  responses: {
    200: jsonResponse(UserRowSchema, "User row"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "patch",
  path: "/admin/users/{id}",
  tags,
  security,
  summary: "Update a user's profile (admin only)",
  request: {
    params: IdParam,
    body: { content: { "application/json": { schema: AdminUserPatch } } },
  },
  responses: {
    200: jsonResponse(UserRowSchema, "Updated user row"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "patch",
  path: "/admin/users/{id}/role",
  tags,
  security,
  summary: "Change a user's role (admin only)",
  request: {
    params: IdParam,
    body: { content: { "application/json": { schema: AdminRolePatch } } },
  },
  responses: {
    200: jsonResponse(UserRowSchema, "Updated user row with new role"),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: "patch",
  path: "/admin/users/{id}/block",
  tags,
  security,
  summary: "Block or unblock a user (admin only)",
  request: {
    params: IdParam,
    body: { content: { "application/json": { schema: AdminBlockPatch } } },
  },
  responses: {
    200: jsonResponse(UserRowSchema, "Updated user row with block state"),
    ...errorResponses(400, 401, 403, 404),
  },
});
