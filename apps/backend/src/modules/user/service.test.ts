import { describe, it, expect, vi, beforeEach } from "vitest";
import type admin from "firebase-admin";
import { userService } from "./service.js";

type Row = { id: number; email: string; roleCode: string | null; blocked: boolean };

const makeDeps = (rows: Row[]) => {
  const setCustomUserClaims = vi.fn().mockResolvedValue(undefined);
  const getUserByEmail = vi.fn().mockResolvedValue({ uid: "fb-uid-1" });
  const firebase = {
    auth: () => ({ getUserByEmail, setCustomUserClaims }),
  } as unknown as admin.app.App;

  // Minimal db stub: only the .select / .insert chains used by service+queries.
  const db = {
    select: () => ({
      from: () => ({
        leftJoin: () => ({ where: vi.fn().mockResolvedValue(rows) }),
        where: vi.fn().mockResolvedValue(rows),
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoNothing: () => ({ returning: vi.fn().mockResolvedValue(rows) }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({ returning: vi.fn().mockResolvedValue(rows) }),
      }),
    }),
  } as never;

  return { db, firebase, setCustomUserClaims, getUserByEmail };
};

describe("userService.getOrCreateByEmail", () => {
  beforeEach(() => vi.clearAllMocks());

  it("syncs role+blocked claims for an existing admin user", async () => {
    const { db, firebase, setCustomUserClaims } = makeDeps([
      { id: 1, email: "a@b.c", roleCode: "admin", blocked: false },
    ]);
    const svc = userService(db, firebase);
    await svc.getOrCreateByEmail({ email: "a@b.c", firstname: null, lastname: null, avatar: null });
    expect(setCustomUserClaims).toHaveBeenCalledWith("fb-uid-1", { role: "admin", blocked: false });
  });

  it("defaults role to 'user' when DB has no role yet", async () => {
    const { db, firebase, setCustomUserClaims } = makeDeps([
      { id: 2, email: "n@b.c", roleCode: null, blocked: false },
    ]);
    const svc = userService(db, firebase);
    await svc.getOrCreateByEmail({ email: "n@b.c", firstname: null, lastname: null, avatar: null });
    expect(setCustomUserClaims).toHaveBeenCalledWith("fb-uid-1", { role: "user", blocked: false });
  });

  it("propagates blocked=true into claims", async () => {
    const { db, firebase, setCustomUserClaims } = makeDeps([
      { id: 3, email: "b@b.c", roleCode: "user", blocked: true },
    ]);
    const svc = userService(db, firebase);
    await svc.getOrCreateByEmail({ email: "b@b.c", firstname: null, lastname: null, avatar: null });
    expect(setCustomUserClaims).toHaveBeenCalledWith("fb-uid-1", { role: "user", blocked: true });
  });

  it("returns the row even if Firebase getUserByEmail fails", async () => {
    const { db, firebase, setCustomUserClaims, getUserByEmail } = makeDeps([
      { id: 4, email: "x@b.c", roleCode: "user", blocked: false },
    ]);
    getUserByEmail.mockRejectedValueOnce(new Error("no such user"));
    const svc = userService(db, firebase);
    const result = await svc.getOrCreateByEmail({ email: "x@b.c", firstname: null, lastname: null, avatar: null });
    expect(result).toMatchObject({ email: "x@b.c", roleCode: "user" });
    expect(setCustomUserClaims).not.toHaveBeenCalled();
  });
});

describe("userService.getOrCreateByEmail — bootstrap admin (ADMIN_EMAIL)", () => {
  const ADMIN_ROLE_ID = 2;
  type StatefulRow = { id: number; email: string; roleid: number | null; roleCode: string | null; blocked: boolean };

  // Stateful stub: users join → current row; roles lookup → admin id; update applies the roleid.
  const makeStatefulDeps = (initial: StatefulRow | null) => {
    let row = initial;
    const update = vi.fn((patch: { roleid?: number }) => {
      if (row && patch.roleid !== undefined) {
        row = { ...row, roleid: patch.roleid, roleCode: patch.roleid === ADMIN_ROLE_ID ? "admin" : "user" };
      }
      return Promise.resolve(row ? [row] : []);
    });
    const setCustomUserClaims = vi.fn().mockResolvedValue(undefined);
    const firebase = {
      auth: () => ({ getUserByEmail: vi.fn().mockResolvedValue({ uid: "fb-uid" }), setCustomUserClaims }),
    } as unknown as admin.app.App;
    const db = {
      select: () => ({
        from: () => ({
          leftJoin: () => ({ where: () => Promise.resolve(row ? [row] : []) }),
          where: () => Promise.resolve([{ id: ADMIN_ROLE_ID }]),
        }),
      }),
      insert: () => ({
        values: (v: { email: string }) => ({
          onConflictDoNothing: () => ({
            returning: () => {
              row = { id: 10, email: v.email, roleid: null, roleCode: null, blocked: false };
              return Promise.resolve([row]);
            },
          }),
        }),
      }),
      update: () => ({ set: (patch: { roleid?: number }) => ({ where: () => ({ returning: () => update(patch) }) }) }),
    } as never;
    return { db, firebase, update, setCustomUserClaims };
  };
  const login = (email: string) => ({ email, firstname: null, lastname: null, avatar: null });

  it("grants admin to ADMIN_EMAIL on first login (new user)", async () => {
    const { db, firebase, setCustomUserClaims } = makeStatefulDeps(null);
    const row = await userService(db, firebase, "boss@x.io").getOrCreateByEmail(login("boss@x.io"));
    expect(row).toMatchObject({ roleid: ADMIN_ROLE_ID, roleCode: "admin" });
    expect(setCustomUserClaims).toHaveBeenCalledWith("fb-uid", { role: "admin", blocked: false });
  });

  it("grants admin to an existing ADMIN_EMAIL user without a role, case-insensitively", async () => {
    const { db, firebase } = makeStatefulDeps({ id: 1, email: "Boss@X.io", roleid: null, roleCode: null, blocked: false });
    const row = await userService(db, firebase, "boss@x.io").getOrCreateByEmail(login("Boss@X.io"));
    expect(row).toMatchObject({ roleCode: "admin" });
  });

  it("keeps an explicitly set role (e.g. demoted via admin UI)", async () => {
    const { db, firebase, update } = makeStatefulDeps({ id: 1, email: "boss@x.io", roleid: 1, roleCode: "user", blocked: false });
    const row = await userService(db, firebase, "boss@x.io").getOrCreateByEmail(login("boss@x.io"));
    expect(row).toMatchObject({ roleCode: "user" });
    expect(update).not.toHaveBeenCalled();
  });

  it("does not promote other users", async () => {
    const { db, firebase, update } = makeStatefulDeps(null);
    const row = await userService(db, firebase, "boss@x.io").getOrCreateByEmail(login("someone@x.io"));
    expect(row).toMatchObject({ roleid: null });
    expect(update).not.toHaveBeenCalled();
  });
});
