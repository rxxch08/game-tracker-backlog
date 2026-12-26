import { z } from "zod";

export const updateUserSchema = z
  .object({
    weeklyHours: z
      .number()
      .gt(0)
      .lte(168)
      .refine((value) => Number(value.toFixed(2)) === value, "At most 2 decimal places"),
    displayName: z.string().trim().min(1).max(50).nullable(),
    bio: z.string().trim().min(1).max(280).nullable(),
    isPublic: z.boolean(),
  })
  .partial()
  .strict()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "At least one field is required",
  );

export const usernameParamSchema = z.string().trim().min(1).max(100);

export const followListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type FollowListQuery = z.infer<typeof followListQuerySchema>;
