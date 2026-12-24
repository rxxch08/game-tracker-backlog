import { DEFAULT_PLAYTIME_HOURS } from "../config/backlog.js";
import { query } from "../db/pool.js";
import { notFound } from "../utils/httpError.js";

type ClearDateRow = {
  duration_hours: number;
  hours_played: number;
  uses_default: boolean;
};

// Work in hundredths of an hour (integers) so sum and ceil stay exact
const toHundredths = (value: number) => Math.round(value * 100);

export const getClearDate = async (userId: string) => {
  const userResult = await query<{ weekly_hours: string }>(
    "SELECT weekly_hours FROM users WHERE id = $1",
    [userId],
  );
  const user = userResult.rows[0];
  if (!user) {
    throw notFound("User not found");
  }

  const { rows } = await query<ClearDateRow>(
    `SELECT COALESCE(g.playtime_hours, $2::int)::float8 AS duration_hours,
            e.hours_played::float8 AS hours_played,
            (g.playtime_hours IS NULL) AS uses_default
     FROM entries e
     JOIN games g ON g.id = e.game_id
     WHERE e.user_id = $1 AND e.status IN ('backlog', 'playing')`,
    [userId, DEFAULT_PLAYTIME_HOURS],
  );

  const remainingHundredths = rows.reduce(
    (total, row) =>
      total + Math.max(toHundredths(row.duration_hours) - toHundredths(row.hours_played), 0),
    0,
  );
  const weeklyHundredths = toHundredths(Number(user.weekly_hours));
  const days =
    remainingHundredths === 0
      ? 0
      : Math.ceil((remainingHundredths * 7) / weeklyHundredths);

  let clearDate: string | null = null;
  if (days > 0) {
    const dateResult = await query<{ clear_date: string }>(
      "SELECT (CURRENT_DATE + $1::int)::text AS clear_date",
      [days],
    );
    clearDate = dateResult.rows[0]!.clear_date;
  }

  return {
    clearDate,
    remainingHours: remainingHundredths / 100,
    weeklyHours: weeklyHundredths / 100,
    gameCount: rows.length,
    estimatedGameCount: rows.filter((row) => row.uses_default).length,
  };
};
