import { z } from "zod";
import {
  UserByEmailQuery,
  UpdateUserInput,
  UserRowSchema,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["user"];
const security = [{ bearerAuth: [] }];

const AvatarUploadSchema = z.object({
  avatar: z.string().openapi({
    type: "string",
    format: "binary",
    description: "PNG/JPEG/WEBP/GIF, max 2MB",
  }),
});

registry.registerPath({
  method: "get",
  path: "/user",
  tags,
  security,
  summary: "Look up a user by email",
  request: { query: UserByEmailQuery },
  responses: {
    200: jsonResponse(z.array(UserRowSchema), "Matching user rows (zero or one — email is unique)"),
    ...errorResponses(400, 401),
  },
});

registry.registerPath({
  method: "get",
  path: "/user/me",
  tags,
  security,
  summary: "Return the caller's user row, creating it on first call",
  responses: {
    200: jsonResponse(UserRowSchema, "User row for the caller"),
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: "patch",
  path: "/user/me",
  tags,
  security,
  summary: "Update the caller's profile fields",
  request: {
    body: { content: { "application/json": { schema: UpdateUserInput } } },
  },
  responses: {
    200: jsonResponse(UserRowSchema, "Updated user row"),
    ...errorResponses(400, 401, 404),
  },
});

registry.registerPath({
  method: "post",
  path: "/user/me/avatar",
  tags,
  security,
  summary: "Upload a new avatar image for the caller",
  request: {
    body: {
      content: { "multipart/form-data": { schema: AvatarUploadSchema } },
    },
  },
  responses: {
    200: jsonResponse(UserRowSchema, "User row with the new avatar URL"),
    ...errorResponses(400, 401, 404),
  },
});
