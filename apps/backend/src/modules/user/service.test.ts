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
