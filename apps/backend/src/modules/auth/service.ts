import type { Db } from "@pkg/db";
import { authQueries } from "./queries.js";

export type LoginEventRecord = {
  email: string;
  success: boolean;
  reason?: string;
  ip?: string;
  userAgent?: string;
};

export function authService(db: Db) {
  const q = authQueries(db);
  return {
    recordLogin: async (event: LoginEventRecord) => {
      const userid = await q.findUserIdByEmail(event.email);
      await q.insertLoginEvent({
        userid,
        email: event.email,
        success: event.success,
        reason: event.reason ?? null,
        ip: event.ip ?? null,
        userAgent: event.userAgent ?? null,
      });
    },
  };
}
export type AuthService = ReturnType<typeof authService>;
