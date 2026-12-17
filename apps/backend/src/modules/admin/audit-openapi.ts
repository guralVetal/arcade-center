import { z } from "zod";
import {
  LoginEventsQuery,
  CronRunsQuery,
  AdminActionsQuery,
} from "@pkg/shared";
import { registry } from "../../docs/openapi/registry.js";
import { jsonResponse, errorResponses } from "../../docs/openapi/responses.js";

const tags = ["admin/audit"];
const security = [{ bearerAuth: [] }];

const LoginEventRowSchema = z.object({
  id: z.number(),
  userid: z.number().nullable(),
  email: z.string(),
  at: z.string(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  success: z.boolean(),
  reason: z.string().nullable(),
});

const CronRunRowSchema = z.object({
  id: z.number(),
  jobName: z.string(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  status: z.string(),
  rowsAffected: z.number().nullable(),
  error: z.string().nullable(),
});

const AdminActionRowSchema = z.object({
  id: z.number(),
  at: z.string(),
  action: z.string(),
  payload: z.unknown().nullable(),
  actorUserId: z.number().nullable(),
  actorEmail: z.string().nullable(),
  targetUserId: z.number().nullable(),
  targetEmail: z.string().nullable(),
});

const paged = <S extends z.ZodTypeAny>(item: S) =>
  z.object({
    rows: z.array(item),
    total: z.number().int().nonnegative(),
  });

registry.registerPath({
  method: "get",
  path: "/admin/login-events",
  tags,
  security,
  summary: "Paginated login events (admin only)",
  request: { query: LoginEventsQuery },
  responses: {
    200: jsonResponse(paged(LoginEventRowSchema), "Page of login events"),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: "get",
  path: "/admin/cron-runs",
  tags,
  security,
  summary: "Paginated cron job run history (admin only)",
  request: { query: CronRunsQuery },
  responses: {
    200: jsonResponse(paged(CronRunRowSchema), "Page of cron runs"),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: "get",
  path: "/admin/admin-actions",
  tags,
  security,
  summary: "Paginated admin action audit log (admin only)",
  request: { query: AdminActionsQuery },
  responses: {
    200: jsonResponse(paged(AdminActionRowSchema), "Page of admin actions"),
    ...errorResponses(400, 401, 403),
  },
});
