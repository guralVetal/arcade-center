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

/**
 * @param adminEmail bootstrap admin (ADMIN_EMAIL). On login, this user gets the `admin`
 *   role if they have no role yet — so a fresh install needs no re-run of the seed after
 *   the first sign-in. A role that is already set (e.g. demoted via the admin UI) is kept.
 */
export function userService(db: Db, firebase: admin.app.App, adminEmail?: string) {
  const q = userQueries(db);
  const updateThenJoin = async (email: string, patch: Parameters<typeof q.updateByEmail>[1]) => {
    const updated = await q.updateByEmail(email, patch);
    if (!updated[0]) return updated;
    return q.findByEmailWithRole(email);
  };
  type UserRow = Awaited<ReturnType<typeof q.findByEmailWithRole>>[number];
  const bootstrapAdmin = async (email: string, row: UserRow): Promise<UserRow> => {
    if (!adminEmail || row.roleid != null) return row;
    if (email.toLowerCase() !== adminEmail.toLowerCase()) return row;
    const adminRoleId = await q.findRoleIdByCode("admin");
    if (adminRoleId == null) {
      console.warn("[bootstrap-admin] role 'admin' not found — run the seed");
      return row;
    }
    await q.updateByEmail(email, { roleid: adminRoleId });
    console.log(`[bootstrap-admin] granted admin role to ${email}`);
    const after = await q.findByEmailWithRole(email);
    return after[0] ?? row;
  };
  return {
    byEmail: q.findByEmailWithRole,
    updateByEmail: async (email: string, patch: UpdateUserInput) => updateThenJoin(email, patch),
    setAvatarByEmail: async (email: string, avatar: string) => updateThenJoin(email, { avatar }),
    getOrCreateByEmail: async (data: UserBootstrap) => {
      const existing = await q.findByEmailWithRole(data.email);
      if (existing[0]) {
        const row = await bootstrapAdmin(data.email, existing[0]);
        await syncFirebaseClaims(firebase, data.email, row.roleCode, row.blocked);
        return row;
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
      const row = after[0] ? await bootstrapAdmin(data.email, after[0]) : undefined;
      if (row) {
        await syncFirebaseClaims(firebase, data.email, row.roleCode, row.blocked);
      }
      return row;
    },
  };
}
export type UserService = ReturnType<typeof userService>;
