import { z } from "zod";
export const UserByEmailQuery = z.object({ email: z.string().email() });
export type UserByEmailQuery = z.infer<typeof UserByEmailQuery>;

const emptyToNull = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : v),
    z.union([z.string().max(max), z.null()]).optional(),
  ).transform((v) => (v == null || v === "" ? null : v));

export const UpdateUserInput = z.object({
  firstname: emptyToNull(100),
  lastname:  emptyToNull(100),
  mobile:    emptyToNull(32),
  theme:     z.preprocess(
    (v) => (v === "" ? null : v),
    z.union([z.enum(["light", "dark"]), z.null()]).optional(),
  ),
});
export type UpdateUserInput = z.infer<typeof UpdateUserInput>;
