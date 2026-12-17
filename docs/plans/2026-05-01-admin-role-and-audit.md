# Admin Role, User Management & Audit Logs — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task.

**Goal:** Add a role-based access system (FK `users.roleid → roles.id`) with an admin area where the bootstrap admin (configured via `ADMIN_EMAIL` env) can list/edit users, change roles, block accounts, and view login + cron + admin-action audit logs.

**Architecture:** One lookup table (`roles`) and three audit tables (`login_events`, `cron_runs`, `admin_actions`). User role is cached as a Firebase custom claim on bootstrap so `requireAdmin` middleware avoids a per-request DB join. Admin-only API routes live under `/api/admin/*`, gated by `authMiddleware → requireActive → requireAdmin`. Every admin-issued mutation (role change, block, profile edit) is recorded in `admin_actions`. Frontend admin pages live under `/admin/*`, gated client-side by the `role.code === 'admin'` returned from `/api/user/me`.

**Tech Stack:** Drizzle ORM (PostgreSQL), Express + Firebase Admin SDK, React + React Router + Ant Design, Vitest.

---

## Conventions

- **Commits:** small, after every passing task. Format: `feat(scope): ...`, `chore(db): ...`, `test(scope): ...`.
- **Tests first:** every backend route/middleware gets a Vitest+supertest test that fails before implementation.
- **Migrations:** generate via `pnpm --filter @pkg/db drizzle-kit generate`. Never hand-edit existing snapshots.
- **No new packages** unless flagged below — current stack already covers everything needed.

---

## PHASE 1 — Schema & Authorization Foundation

### T1. Create `roles` schema

- **Create:** `packages/db/src/schema/roles.ts`
- **Modify:** `packages/db/src/schema/index.ts`, `packages/db/drizzle.config.ts`

```ts
// packages/db/src/schema/roles.ts
import { pgTable, serial, text, uniqueIndex } from "drizzle-orm/pg-core";

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),         // 'admin' | 'user'
  name: text("name").notNull(),
  description: text("description"),
}, (t) => ({
  rolesCodeUnique: uniqueIndex("roles_code_unique").on(t.code),
}));
```

In `index.ts` add `export * from "./roles.js";`. In `drizzle.config.ts`, append `"./src/schema/roles.ts"` to the `schema` array (alphabetical, after `oil.ts`).

**Commit:** `feat(db): add roles schema`

---

### T2. Convert `users.roleid` to FK + add `blocked` column

- **Modify:** `packages/db/src/schema/users.ts`

Rationale: the existing `active` column has a default of `true` and is unused; we keep it for "soft delete" semantics and add an explicit `blocked` boolean for admin-issued bans, since "blocked by admin" and "deactivated/deleted account" are different states.

```ts
import { pgTable, serial, text, timestamp, boolean, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { roles } from "./roles.js";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  firstname: text("firstname"),
  lastname: text("lastname"),
  mobile: text("mobile"),
  email: text("email"),
  theme: text("theme"),
  avatar: text("avatar"),
  registeredat: timestamp("registeredat", { withTimezone: true }).notNull(),
  lastlogin: timestamp("lastlogin", { withTimezone: true }),
  accountid: serial("accountid"),
  roleid: integer("roleid").references(() => roles.id),
  active: boolean("active").default(true),
  blocked: boolean("blocked").notNull().default(false),
  blockedat: timestamp("blockedat", { withTimezone: true }),
  blockedreason: text("blockedreason"),
}, (t) => ({
  emailUnique: uniqueIndex("users_email_unique").on(t.email),
}));
```

**Commit:** `feat(db): roleid as FK, add blocked fields`

---

### T3. Generate + tweak migration for roles + users

- **Run:** `pnpm --filter @pkg/db drizzle-kit generate`
- **Verify:** new `0002_*.sql` appears in `packages/db/drizzle/`. Open it.

The generated migration will try to alter `roleid` from `text → integer`. Since current data is all NULL (confirmed by user), the type cast is safe but drizzle-kit may emit a `USING` clause that fails. Manually replace the alter with:

```sql
ALTER TABLE "users" DROP COLUMN "roleid";
ALTER TABLE "users" ADD COLUMN "roleid" integer REFERENCES "roles"("id");
```

Keep the rest of the generated file as-is.

- **Run:** `pnpm --filter @pkg/db migrate`
- **Verify in psql:** `\d users` shows `roleid integer` with FK; `\d roles` exists.

**Commit:** `chore(db): migration for roles + users.roleid FK + blocked fields`

---

### T4. Add `login_events`, `cron_runs`, `admin_actions` schemas + migration

- **Create:** `packages/db/src/schema/login-events.ts`

```ts
import { pgTable, serial, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { users } from "./users.js";

export const loginEvents = pgTable("login_events", {
  id: serial("id").primaryKey(),
  userid: integer("userid").references(() => users.id),
  email: text("email").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  success: boolean("success").notNull(),
  reason: text("reason"),
});
```

- **Create:** `packages/db/src/schema/cron-runs.ts`

```ts
import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";

export const cronRuns = pgTable("cron_runs", {
  id: serial("id").primaryKey(),
  jobName: text("job_name").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").notNull(),    // 'running' | 'success' | 'failed'
  rowsAffected: integer("rows_affected"),
  error: text("error"),
});
```

- **Create:** `packages/db/src/schema/admin-actions.ts`

```ts
import { pgTable, serial, text, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { users } from "./users.js";

export const adminActions = pgTable("admin_actions", {
  id: serial("id").primaryKey(),
  actorUserId:  integer("actor_user_id").references(() => users.id),
  targetUserId: integer("target_user_id").references(() => users.id),
  action: text("action").notNull(),     // 'role_change' | 'block' | 'unblock' | 'profile_edit'
  payload: jsonb("payload"),            // { from: 'user', to: 'admin' } / { reason: '...' } / { fields: {...} }
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
```

- **Modify:** `packages/db/src/schema/index.ts` (export all three)
- **Modify:** `packages/db/drizzle.config.ts` (append all three paths)
- **Run:** `pnpm --filter @pkg/db drizzle-kit generate` → `pnpm --filter @pkg/db migrate`

**Commit:** `feat(db): add login_events, cron_runs, admin_actions tables`

---

### T5. Seed `roles` table and bootstrap initial admin (admin email from env)

- **Modify:** root `.env` and `.env.example` — add `ADMIN_EMAIL=<admin-email>`.
- **Modify:** `apps/backend/src/config/env.ts` — add `ADMIN_EMAIL: requiredString("ADMIN_EMAIL")` to the zod schema. Backend will use it later when promoting users / labelling actor in audit logs for system-bootstrapped runs.
- **Create:** `packages/db/src/seed.ts`

```ts
import "dotenv/config";
import { eq } from "drizzle-orm";
import { createDb, schema } from "./index.js";

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    throw new Error("ADMIN_EMAIL env var is required to seed the bootstrap admin");
  }

  const { db, pool } = createDb({
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER ?? "postgres",
    password: process.env.DB_PASSWORD ?? "postgres",
    database: process.env.DB_NAME ?? "currencydb",
  });

  await db.insert(schema.roles).values([
    { code: "user",  name: "Користувач" },
    { code: "admin", name: "Адмін", description: "Повний доступ" },
  ]).onConflictDoNothing({ target: schema.roles.code });

  const [adminRole] = await db.select().from(schema.roles).where(eq(schema.roles.code, "admin"));
  if (!adminRole) throw new Error("admin role not found after seed");

  await db.update(schema.users)
    .set({ roleid: adminRole.id })
    .where(eq(schema.users.email, adminEmail));

  await pool.end();
  console.log(`seed done — admin bootstrap target: ${adminEmail}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
```

- **Modify:** `packages/db/package.json` — add script `"seed": "tsx src/seed.ts"`.
- **Run:** `pnpm --filter @pkg/db seed`. Verify in psql: `SELECT email, roleid FROM users WHERE email=$ADMIN_EMAIL;` returns the admin role id.

The seed is idempotent — safe to re-run. If `ADMIN_EMAIL` is changed later, re-running re-targets the new email (does **not** demote the previous admin — that is intentional, do it via UI).

**Commit:** `feat(db): roles seed + admin bootstrap from ADMIN_EMAIL env`

---

### T6. `requireRole` and `requireActive` middleware (TDD)

- **Create:** `apps/backend/src/middleware/require-role.ts`
- **Create:** `apps/backend/src/middleware/require-role.test.ts` (failing first)

```ts
// require-role.test.ts
import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { requireRole } from "./require-role.js";

const app = (role?: string) => {
  const a = express();
  a.use((req, _res, next) => { req.user = role ? { role } as any : undefined; next(); });
  a.get("/x", requireRole("admin"), (_req, res) => res.json({ ok: true }));
  return a;
};

describe("requireRole", () => {
  it("401 when no req.user", async () => {
    const res = await request(app()).get("/x");
    expect(res.status).toBe(401);
  });
  it("403 when role mismatch", async () => {
    const res = await request(app("user")).get("/x");
    expect(res.status).toBe(403);
  });
  it("200 when role matches", async () => {
    const res = await request(app("admin")).get("/x");
    expect(res.status).toBe(200);
  });
});
```

```ts
// require-role.ts
import { RequestHandler } from "express";
import { ForbiddenError, UnauthorizedError } from "../lib/http-errors.js";

declare module "express-serve-static-core" {
  interface Request { user?: { uid?: string; email?: string; role?: string; blocked?: boolean } & Record<string, unknown> }
}

export function requireRole(expected: string): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError("INVALID_TOKEN", "No user on request"));
    if (req.user.role !== expected) return next(new ForbiddenError("FORBIDDEN", "Insufficient role"));
    next();
  };
}

export const requireActive: RequestHandler = (req, _res, next) => {
  if (req.user?.blocked) return next(new ForbiddenError("BLOCKED", "Account is blocked"));
  next();
};
```

- **Modify:** `apps/backend/src/lib/http-errors.ts` — add `ForbiddenError` (status 403) using the same shape as the existing errors.
- **Run:** `pnpm --filter backend test require-role` — green.

**Commit:** `feat(backend): requireRole + requireActive middleware`

---

### T7. Set Firebase custom claims (`role`, `blocked`) on user bootstrap

- **Modify:** `apps/backend/src/modules/user/service.ts` — pass firebase admin into the service so `getOrCreateByEmail` can call `auth.setCustomUserClaims`.
- **Modify:** `apps/backend/src/server.ts` — pass `deps.firebase` into `userService(deps.db, deps.firebase)`.
- **Modify:** `apps/backend/src/modules/user/queries.ts` — add `findByEmailWithRole` that joins `roles`.

```ts
// queries.ts (new function)
findByEmailWithRole: (email: string) => db
  .select({
    id: schema.users.id,
    email: schema.users.email,
    firstname: schema.users.firstname,
    lastname: schema.users.lastname,
    avatar: schema.users.avatar,
    theme: schema.users.theme,
    roleid: schema.users.roleid,
    blocked: schema.users.blocked,
    roleCode: schema.roles.code,
  })
  .from(schema.users)
  .leftJoin(schema.roles, eq(schema.users.roleid, schema.roles.id))
  .where(eq(schema.users.email, email)),
```

```ts
// service.ts — getOrCreateByEmail (updated tail)
const row = (await q.findByEmailWithRole(data.email))[0];
if (row?.id) {
  // sync custom claims so frontend & middleware stay in sync
  const fbUser = await firebase.auth().getUserByEmail(data.email).catch(() => null);
  if (fbUser) {
    await firebase.auth().setCustomUserClaims(fbUser.uid, {
      role: row.roleCode ?? "user",
      blocked: row.blocked === true,
    });
  }
}
return row;
```

- **Modify:** `apps/backend/src/middleware/auth.ts` — copy `role` and `blocked` from the verified token onto `req.user`:

```ts
const decoded = await firebase.auth().verifyIdToken(token);
req.user = {
  ...decoded,
  role: (decoded.role as string | undefined) ?? "user",
  blocked: decoded.blocked === true,
};
```

- **Test:** add a unit test for `getOrCreateByEmail` that mocks `firebase.auth()` and asserts `setCustomUserClaims` is called with the role from the joined row.

**Commit:** `feat(backend): mirror role/blocked into firebase custom claims`

---

### T8. Force token refresh on frontend after role/blocked changes

- **Modify:** `apps/frontend/src/hooks/useUser.ts` (read first to confirm shape) — after `/api/user/me` returns, if response includes `roleCode`, call `firebaseAuth.currentUser?.getIdToken(true)` to pull the new claims.
- **Modify:** `apps/frontend/src/App.tsx:56` — replace `(info as { roleid?: string }).roleid` with `(info as { roleCode?: string }).roleCode`.

**Commit:** `feat(frontend): use roleCode from /me + refresh token on role change`

---

## PHASE 2 — Audit Logging

### T9. Login event endpoint + capture (TDD)

- **Create:** `apps/backend/src/modules/auth/router.ts`, `service.ts`, `queries.ts`, `router.test.ts`
- **Create test first:**

```ts
// modules/auth/router.test.ts
import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import { authEventsRouter } from "./router.js";

describe("POST /api/auth/login-event", () => {
  it("records a login event", async () => {
    const insert = vi.fn().mockResolvedValue([{ id: 1 }]);
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { email: "a@b.c" } as any; next(); });
    app.use("/api/auth", authEventsRouter({ recordLogin: insert } as any));
    const res = await request(app)
      .post("/api/auth/login-event")
      .send({ success: true });
    expect(res.status).toBe(200);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ email: "a@b.c", success: true }));
  });
});
```

- **Implement** router posting `{ success, reason? }` and writing into `loginEvents` (capture `req.ip`, `req.headers["user-agent"]`, look up `userid` by email).
- **Mount in `server.ts`:** `app.use("/api/auth", auth, authEventsRouter(authService(deps.db)))`.
- **Modify frontend** `apps/frontend/src/pages/login.tsx` — after Firebase signIn resolves, fire `POST /api/auth/login-event { success: true }`. On failure (catch block), fire `{ success: false, reason: <error code> }`.

**Commit:** `feat(audit): record login events`

---

### T10. Cron run logging wrapper (TDD)

- **Create:** `apps/scraper/src/lib/cron-run.ts`

```ts
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import { eq } from "drizzle-orm";

export async function withCronRun<T>(
  db: Db, jobName: string, fn: () => Promise<T>,
): Promise<T> {
  const [run] = await db.insert(schema.cronRuns)
    .values({ jobName, startedAt: new Date(), status: "running" })
    .returning({ id: schema.cronRuns.id });

  try {
    const result = await fn();
    await db.update(schema.cronRuns)
      .set({ finishedAt: new Date(), status: "success" })
      .where(eq(schema.cronRuns.id, run.id));
    return result;
  } catch (err) {
    await db.update(schema.cronRuns)
      .set({
        finishedAt: new Date(),
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
      })
      .where(eq(schema.cronRuns.id, run.id));
    throw err;
  }
}
```

- **Test first:** `apps/scraper/src/lib/cron-run.test.ts` with an in-memory `db` mock — verify a "running" row is inserted, then updated to "success" or "failed".
- **Modify:** `apps/scraper/src/index.ts`

```ts
cron.schedule("0 8-18/1 * * *", async () => {
  log.info("cron tick — starting jobs");
  await withCronRun(db, "exchangers", () => runExchangersJob(db));
  await withCronRun(db, "oil",        () => runOilJob(db));
  log.info("cron tick — done");
});
```

**Commit:** `feat(audit): log cron runs to DB`

---

## PHASE 3 — Admin API + UI

### T11. Admin API: list/edit users, set role, block (TDD)

- **Create:** `apps/backend/src/modules/admin/users-router.ts`, `users-service.ts`, `users-queries.ts`, `users-router.test.ts`

Endpoints (all gated by `auth → requireActive → requireRole("admin")`):

| Method | Path                           | Purpose |
|--------|--------------------------------|---------|
| GET    | `/api/admin/users`             | paginated list (`?page=&limit=&q=`) |
| GET    | `/api/admin/users/:id`         | single user |
| PATCH  | `/api/admin/users/:id`         | edit profile fields (firstname, lastname, mobile, theme) |
| PATCH  | `/api/admin/users/:id/role`    | body `{ roleCode: 'admin'\|'user' }` |
| PATCH  | `/api/admin/users/:id/block`   | body `{ blocked: boolean, reason?: string }` |

After role change or block change, look up the user's Firebase UID by email and `setCustomUserClaims`. Frontend's next token refresh picks it up.

**Audit:** every mutation in this router (PATCH on profile / role / block) writes a row to `admin_actions` with:
- `actorUserId` = current admin's `users.id` (looked up by `req.user.email`)
- `targetUserId` = `:id` from the path
- `action` = `'profile_edit' | 'role_change' | 'block' | 'unblock'` (block endpoint emits `block` or `unblock` based on the new value)
- `payload` = JSON capturing the change. Examples: `{ from: 'user', to: 'admin' }`, `{ reason: '...' }`, `{ fields: { firstname: 'X' } }`

The write happens in the same transaction as the user mutation so a partial state is impossible. Failures here surface to the client as 500 — we'd rather block the change than lose the audit row.

- **Validation:** add zod schemas to `packages/shared/src/schemas/admin.ts` (`AdminUserPatch`, `AdminRolePatch`, `AdminBlockPatch`). Re-export via `packages/shared/src/index.ts`.
- **Tests:** smoke each endpoint with stubbed service; assert 403 when `req.user.role !== "admin"`.
- **Mount:** `app.use("/api/admin/users", auth, requireActive, requireRole("admin"), adminUsersRouter(...));`

**Commit:** `feat(admin): user management API`

---

### T12. Admin API: read login events + cron runs (TDD)

- **Create:** `apps/backend/src/modules/admin/audit-router.ts` etc. Same gating.

| Method | Path                       | Purpose |
|--------|----------------------------|---------|
| GET    | `/api/admin/login-events`  | `?email=&from=&to=&page=&limit=` |
| GET    | `/api/admin/cron-runs`     | `?jobName=&status=&page=&limit=` |
| GET    | `/api/admin/admin-actions` | `?actorEmail=&targetEmail=&action=&page=&limit=` (joins users twice for actor/target email display) |

Order by `at desc` / `started_at desc`. Default limit 50, max 200.

**Commit:** `feat(admin): audit log API`

---

### T13. Frontend: admin pages

- **Create:** `apps/frontend/src/pages/admin/users.tsx`, `apps/frontend/src/pages/admin/login-logs.tsx`, `apps/frontend/src/pages/admin/cron-logs.tsx`, `apps/frontend/src/pages/admin/admin-actions.tsx`
- **Modify:** `apps/frontend/src/api/endpoints.ts` — add admin endpoints.
- **Modify:** `apps/frontend/src/App.tsx` — replace the existing `role === "admin"` block with admin routes:

```tsx
{role === "admin" && (
  <>
    <Route path="admin/users"         element={<AdminUsersPage />} />
    <Route path="admin/login-logs"    element={<AdminLoginLogsPage />} />
    <Route path="admin/cron-logs"     element={<AdminCronLogsPage />} />
    <Route path="admin/admin-actions" element={<AdminActionsPage />} />
  </>
)}
```

- **Modify:** `apps/frontend/src/components/MenuItem.tsx` — when `role === "admin"`, append a sub-menu "Адмін" with four links (Користувачі, Логи входу, Логи крона, Дії адмінів).

#### `users.tsx` — Ant Design `Table` with columns:

| Column | Editable |
|--------|----------|
| email | no |
| firstname / lastname | inline (PATCH `/admin/users/:id`) |
| roleCode | dropdown → PATCH `/admin/users/:id/role` |
| blocked | switch + modal for reason → PATCH `/admin/users/:id/block` |
| lastlogin | display |
| registeredat | display |

Search input above the table (debounced) → passes `q` to API.

#### `login-logs.tsx`

Table: `at`, `email`, `success` (tag), `ip`, `userAgent`, `reason`. Filters: email, from/to date pickers.

#### `cron-logs.tsx`

Table: `jobName`, `startedAt`, `finishedAt`, duration (computed), `status` (tag), `rowsAffected`, `error` (truncated, click to expand). Filters: jobName select, status.

#### `admin-actions.tsx`

Table: `at`, `actorEmail`, `action` (tag), `targetEmail`, `payload` (`<pre>` JSON, expandable). Filters: actorEmail, targetEmail, action select.

**Commit:** `feat(admin): admin UI pages`

---

### T14. Manual smoke test

1. Run all services: `docker compose up -d postgres && pnpm dev` (backend, scraper, frontend).
2. Log in as the `ADMIN_EMAIL` user → confirm `Адмін` menu appears, three pages render.
3. Log in as a non-admin → confirm `Адмін` menu hidden and direct visit to `/admin/users` 404s on the React side AND `/api/admin/users` returns 403.
4. As admin, promote another user to admin → that user signs out and back in → admin menu now visible to them.
5. As admin, block a user → that user is signed out / refused on next API call.
6. Wait one cron tick → `cron-logs` shows two rows (`exchangers`, `oil`) with `success`.
7. Force a cron failure (point scraper at bad URL) → row appears with `status='failed'` + error text.

Document any issues found before closing the task.

**Commit:** `docs(admin): smoke-test results`

---

## Out of Scope (intentional YAGNI)

- Pagination cursors (offset is fine at current scale).
- Audit log retention / archival.
- Per-permission ACL (only two roles for now).
- Rate-limiting admin endpoints.
- Email notifications on block/role-change.
- Admin-action **diff** retention (e.g., previous full user JSON before edit) — only the changed fields are stored in `payload`.

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Token claim staleness — admin promotes user, user has stale token without `role=admin` | Frontend force-refreshes token after `/api/user/me` returns; admin actions also call `revokeRefreshTokens` so the next refresh issues fresh claims |
| Migration fails because `roleid` had non-null text values we missed | Confirmed all NULL by user; T3 step explicitly verifies before applying |
| `setCustomUserClaims` fails when Firebase user doesn't yet exist | Wrap in try/catch and continue — DB is the source of truth, claims are a cache |
| Cron wrapper hides errors from logs | `withCronRun` re-throws after recording, so existing pino error path still fires |

---

## Execution Order Summary

T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13 → T14
