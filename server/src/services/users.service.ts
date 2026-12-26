import { query } from "../db/pool.js";
import type { UpdateUserInput } from "../schemas/users.schemas.js";
import { notFound } from "../utils/httpError.js";
import { toPublicUser, type PublicUser, type UserRow } from "./auth.service.js";

const UPDATE_COLUMNS = {
  weeklyHours: "weekly_hours",
  displayName: "display_name",
  bio: "bio",
  isPublic: "is_public",
} as const;

export const updateMe = async (userId: string, input: UpdateUserInput): Promise<PublicUser> => {
  const params: unknown[] = [];
  const assignments: string[] = [];
  const set = (column: string, value: unknown) => {
    params.push(value);
    assignments.push(`${column} = $${params.length}`);
  };

  for (const [field, column] of Object.entries(UPDATE_COLUMNS)) {
    const value = input[field as keyof typeof UPDATE_COLUMNS];
    if (value !== undefined) {
      set(column, value);
    }
  }
  params.push(userId);

  const { rows } = await query<UserRow>(
    `UPDATE users SET ${assignments.join(", ")}, updated_at = now()
     WHERE id = $${params.length}
     RETURNING *`,
    params,
  );
  const row = rows[0];
  if (!row) {
    throw notFound("User not found");
  }
  return toPublicUser(row);
};
