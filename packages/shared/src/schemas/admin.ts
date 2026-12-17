import { z } from "zod";

const trimToNull = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : v),
    z.union([z.string().max(max), z.null()]).optional(),
  ).transform((v) => (v == null || v === "" ? null : v));

export const AdminUsersListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().min(1).max(200).optional(),
});
export type AdminUsersListQuery = z.infer<typeof AdminUsersListQuery>;

export const AdminUserPatch = z.object({
  firstname: trimToNull(100),
  lastname:  trimToNull(100),
  mobile:    trimToNull(32),
  theme: z.preprocess(
    (v) => (v === "" ? null : v),
    z.union([z.enum(["light", "dark"]), z.null()]).optional(),
  ),
});
export type AdminUserPatch = z.infer<typeof AdminUserPatch>;

export const AdminRolePatch = z.object({
  roleCode: z.enum(["user", "admin"]),
});
export type AdminRolePatch = z.infer<typeof AdminRolePatch>;

export const AdminBlockPatch = z.object({
  blocked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export type AdminBlockPatch = z.infer<typeof AdminBlockPatch>;

export const AdminAction = z.enum(["profile_edit", "role_change", "block", "unblock"]);
export type AdminAction = z.infer<typeof AdminAction>;

const PaginationDefaults = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

export const LoginEventsQuery = z.object({
  ...PaginationDefaults,
  email: z.string().trim().min(1).max(200).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export type LoginEventsQuery = z.infer<typeof LoginEventsQuery>;

export const CronRunsQuery = z.object({
  ...PaginationDefaults,
  jobName: z.string().trim().min(1).max(100).optional(),
  status: z.enum(["running", "success", "failed"]).optional(),
});
export type CronRunsQuery = z.infer<typeof CronRunsQuery>;

export const AdminActionsQuery = z.object({
  ...PaginationDefaults,
  actorEmail: z.string().trim().min(1).max(200).optional(),
  targetEmail: z.string().trim().min(1).max(200).optional(),
  action: AdminAction.optional(),
});
export type AdminActionsQuery = z.infer<typeof AdminActionsQuery>;
