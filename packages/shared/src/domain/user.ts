import { z } from "zod";

export const UserRowSchema = z.object({
  id: z.number(),
  firstname: z.string().nullable(),
  lastname: z.string().nullable(),
  mobile: z.string().nullable(),
  email: z.string().nullable(),
  theme: z.string().nullable(),
  avatar: z.string().nullable(),
  registeredat: z.string(),
  lastlogin: z.string().nullable(),
  roleid: z.number().nullable(),
  roleCode: z.string().nullable(),
  blocked: z.boolean(),
  blockedat: z.string().nullable(),
  blockedreason: z.string().nullable(),
});
export type UserRow = z.infer<typeof UserRowSchema>;
