import { query } from "../db/pool.js";
import { notFound } from "../utils/httpError.js";
import { toPublicUser, type PublicUser, type UserRow } from "./auth.service.js";

export const updateWeeklyHours = async (userId: string, weeklyHours: number): Promise<PublicUser> => {
  const { rows } = await query<UserRow>(
    `UPDATE users SET weekly_hours = $1, updated_at = now()
     WHERE id = $2
     RETURNING *`,
    [weeklyHours, userId],
  );
  const row = rows[0];
  if (!row) {
    throw notFound("User not found");
  }
  return toPublicUser(row);
};
