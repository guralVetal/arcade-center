import type admin from "firebase-admin";
import type { Db } from "@pkg/db";
import type { AdminUserPatch, AdminUsersListQuery } from "@pkg/shared";
import { BadRequestError, NotFoundError } from "../../lib/http-errors.js";
import { adminUsersQueries } from "./users-queries.js";

async function syncFirebaseClaims(
  firebase: admin.app.App,
  email: string,
  role: string,
  blocked: boolean,
  revokeOnBlock: boolean,
): Promise<void> {
  try {
    const fbUser = await firebase.auth().getUserByEmail(email);
    await firebase.auth().setCustomUserClaims(fbUser.uid, { role, blocked });
    if (revokeOnBlock && blocked) {
      await firebase.auth().revokeRefreshTokens(fbUser.uid);
    }
  } catch {
    // DB is source of truth — claim sync is best-effort.
  }
}

export function adminUsersService(db: Db, firebase: admin.app.App) {
  const q = adminUsersQueries(db);

  const requireActor = async (actorEmail: string) => {
    const id = await q.findUserIdByEmail(actorEmail);
    if (!id) throw new BadRequestError("BAD_REQUEST", "Actor user not found in DB");
    return id;
  };

  const requireTarget = async (id: number) => {
    const row = await q.byId(id);
    if (!row) throw new NotFoundError("Target user not found");
    return row;
  };

  return {
    list: (params: AdminUsersListQuery) => q.list(params),

    byId: q.byId,

    updateProfile: async (actorEmail: string, targetId: number, patch: AdminUserPatch) => {
      const actorId = await requireActor(actorEmail);
      await requireTarget(targetId);
      const updated = await q.updateProfile(targetId, patch);
      if (!updated[0]) throw new NotFoundError("Target user not found");
      await q.insertAction({
        actorUserId: actorId,
        targetUserId: targetId,
        action: "profile_edit",
        payload: { fields: patch },
      });
      const fresh = await q.byId(targetId);
      if (!fresh) throw new NotFoundError("Target user not found");
      return fresh;
    },

    setRole: async (actorEmail: string, targetId: number, roleCode: string) => {
      const actorId = await requireActor(actorEmail);
      const target = await requireTarget(targetId);
      const newRoleId = await q.findRoleIdByCode(roleCode);
      if (!newRoleId) throw new BadRequestError("BAD_REQUEST", `Unknown role code: ${roleCode}`);

      const updated = await q.setRoleId(targetId, newRoleId);
      if (!updated[0]) throw new NotFoundError("Target user not found");

      await q.insertAction({
        actorUserId: actorId,
        targetUserId: targetId,
        action: "role_change",
        payload: { from: target.roleCode ?? "user", to: roleCode },
      });

      if (target.email) {
        await syncFirebaseClaims(firebase, target.email, roleCode, target.blocked, false);
      }

      const fresh = await q.byId(targetId);
      if (!fresh) throw new NotFoundError("Target user not found");
      return fresh;
    },

    setBlocked: async (
      actorEmail: string,
      targetId: number,
      blocked: boolean,
      reason: string | null,
    ) => {
      const actorId = await requireActor(actorEmail);
      const target = await requireTarget(targetId);

      const updated = await q.setBlocked(targetId, blocked, reason);
      if (!updated[0]) throw new NotFoundError("Target user not found");

      await q.insertAction({
        actorUserId: actorId,
        targetUserId: targetId,
        action: blocked ? "block" : "unblock",
        payload: { reason: reason ?? undefined },
      });

      if (target.email) {
        await syncFirebaseClaims(
          firebase,
          target.email,
          target.roleCode ?? "user",
          blocked,
          true,
        );
      }

      const fresh = await q.byId(targetId);
      if (!fresh) throw new NotFoundError("Target user not found");
      return fresh;
    },
  };
}
export type AdminUsersService = ReturnType<typeof adminUsersService>;
