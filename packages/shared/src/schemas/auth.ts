import { z } from "zod";

export const LoginEventInput = z.object({
  email: z.string().email(),
  success: z.boolean(),
  reason: z.string().max(200).optional(),
});
export type LoginEventInput = z.infer<typeof LoginEventInput>;
