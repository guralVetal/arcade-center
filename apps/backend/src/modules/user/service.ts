import type admin from "firebase-admin";
import type { Db } from "@pkg/db";
import type { UpdateUserInput } from "@pkg/shared";
import { userQueries } from "./queries.js";

export type UserBootstrap = {
  email: string;
  firstname: string | null;
  lastname: string | null;
  avatar: string | null;
};

async function syncFirebaseClaims(
  firebase: admin.app.App,
  email: string,
  roleCode: string | null,
  blocked: boolean,
): Promise<void> {
  try {
    const fbUser = await firebase.auth().getUserByEmail(email);
    await firebase.auth().setCustomUserClaims(fbUser.uid, {
      role: roleCode ?? "user",
      blocked,
    });
    console.log(`[claims] synced ${email} uid=${fbUser.uid} role=${roleCode ?? "user"} blocked=${blocked}`);
  } catch (err) {
    // DB is source of truth — claim sync is best-effort. But log so silent failures
    // don't masquerade as 'works in DB but admin endpoints 403'.
    console.warn(`[claims] sync FAILED for ${email}:`, err instanceof Error ? err.message : err);
  }
}

export function userService(db: Db, firebase: admin.app.App) {
  const q = userQueries(db);
  const updateThenJoin = async (email: string, patch: Parameters<typeof q.updateByEmail>[1]) => {
    const updated = await q.updateByEmail(email, patch);
    if (!updated[0]) return updated;
    return q.findByEmailWithRole(email);
  };
  return {
    byEmail: q.findByEmailWithRole,
    updateByEmail: async (email: string, patch: UpdateUserInput) => updateThenJoin(email, patch),
    setAvatarByEmail: async (email: string, avatar: string) => updateThenJoin(email, { avatar }),
    getOrCreateByEmail: async (data: UserBootstrap) => {
      const existing = await q.findByEmailWithRole(data.email);
      if (existing[0]) {
        await syncFirebaseClaims(firebase, data.email, existing[0].roleCode, existing[0].blocked);
        return existing[0];
      }
      const now = new Date();
      await q.insertIgnoreEmailConflict({
        email: data.email,
        firstname: data.firstname,
        lastname: data.lastname,
        avatar: data.avatar,
        registeredat: now,
        lastlogin: now,
      });
      const after = await q.findByEmailWithRole(data.email);
      const row = after[0];
      if (row) {
        await syncFirebaseClaims(firebase, data.email, row.roleCode, row.blocked);
      }
      return row;
    },
  };
}
export type UserService = ReturnType<typeof userService>;
