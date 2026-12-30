import { DEFAULT_PLAYTIME_HOURS } from "../config/backlog.js";
import { query } from "../db/pool.js";
import type { RouletteQuery } from "../schemas/roulette.schemas.js";
import { notFound } from "../utils/httpError.js";
import { getEntry, type Entry } from "./entries.service.js";

type CandidateRow = {
  id: string;
  remaining_hours: number;
  is_estimate: boolean;
};

// Work in hundredths of an hour (integers) so the remaining time stays exact
const toHundredths = (value: number) => Math.round(value * 100);

export const suggestGame = async (
  userId: string,
  input: RouletteQuery,
): Promise<{ entry: Entry; remainingHours: number; isEstimate: boolean }> => {
  const params: unknown[] = [userId, DEFAULT_PLAYTIME_HOURS, input.hours];
  let platformCondition = "";
  if (input.platform) {
    params.push(input.platform);
    platformCondition = `AND e.platform = $${params.length}`;
  }

  const { rows } = await query<CandidateRow>(
    `SELECT e.id,
            GREATEST(COALESCE(g.playtime_hours, $2::int)::numeric - e.hours_played, 0)::float8 AS remaining_hours,
            (g.playtime_hours IS NULL) AS is_estimate,
            CASE
              WHEN e.status = 'playing' THEN 1
              WHEN GREATEST(COALESCE(g.playtime_hours, $2::int)::numeric - e.hours_played, 0) <= $3::numeric THEN 2
              ELSE 3
            END AS priority
     FROM entries e
     JOIN games g ON g.id = e.game_id
     WHERE e.user_id = $1 AND e.status IN ('backlog', 'playing') ${platformCondition}
     ORDER BY priority, random()
     LIMIT 1`,
    params,
  );

  const chosen = rows[0];
  if (!chosen) {
    throw notFound("No game to suggest");
  }

  return {
    entry: await getEntry(userId, chosen.id),
    remainingHours: toHundredths(chosen.remaining_hours) / 100,
    isEstimate: chosen.is_estimate,
  };
};
