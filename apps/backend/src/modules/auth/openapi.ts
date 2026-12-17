import { z } from "zod";
import { LoginEventInput } from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const OkResponse = z.object({ ok: z.literal(true) });

// Public endpoint — failed sign-ins have no token, so no `security` here.
registry.registerPath({
  method: "post",
  path: "/auth/login-event",
  tags: ["auth"],
  summary: "Record a frontend login attempt (success or failure)",
  request: {
    body: { content: { "application/json": { schema: LoginEventInput } } },
  },
  responses: {
    200: jsonResponse(OkResponse, "Event accepted"),
    ...errorResponses(400),
  },
});
