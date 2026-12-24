import { z } from "zod";

export const updateUserSchema = z
  .object({
    weeklyHours: z
      .number()
      .gt(0)
      .lte(168)
      .refine((value) => Number(value.toFixed(2)) === value, "At most 2 decimal places"),
  })
  .strict();

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
