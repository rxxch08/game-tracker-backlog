import { DEFAULT_PLAYTIME_HOURS } from "../config/backlog.js";
import { query } from "../db/pool.js";
import { ENTRY_STATUSES, type EntryStatus } from "../schemas/entries.schemas.js";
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

type StatsSummaryRow = {
  total_entries: string;
  total_hours: number;
  average_rating: number | null;
};
type StatusCountRow = { status: EntryStatus; count: string };
type GenreCountRow = { genre: string; count: string };

export const getStats = async (userId: string) => {
  const [summaryResult, statusResult, genreResult] = await Promise.all([
    query<StatsSummaryRow>(
      `SELECT count(*) AS total_entries,
              COALESCE(SUM(e.hours_played), 0)::float8 AS total_hours,
              AVG(e.rating)::float8 AS average_rating
       FROM entries e
       WHERE e.user_id = $1`,
      [userId],
    ),
    query<StatusCountRow>(
      "SELECT status, count(*) FROM entries WHERE user_id = $1 GROUP BY status",
      [userId],
    ),
    query<GenreCountRow>(
      `SELECT genre_list.genre, count(*) AS count
       FROM entries e
       JOIN games g ON g.id = e.game_id
       CROSS JOIN LATERAL unnest(g.genres) AS genre_list(genre)
       WHERE e.user_id = $1
       GROUP BY genre_list.genre
       ORDER BY count(*) DESC, genre_list.genre ASC
       LIMIT 5`,
      [userId],
    ),
  ]);

  const summary = summaryResult.rows[0]!;
  const gameCounts = Object.fromEntries(
    ENTRY_STATUSES.map((status) => [status, 0]),
  ) as Record<EntryStatus, number>;
  for (const row of statusResult.rows) {
    gameCounts[row.status] = Number(row.count);
  }
  const total = Number(summary.total_entries);

  return {
    gameCounts,
    totalHours: Math.round(summary.total_hours * 100) / 100,
    averageRating:
      summary.average_rating === null ? null : Math.round(summary.average_rating * 100) / 100,
    completionRate: total === 0 ? 0 : gameCounts.completed / total,
    topGenres: genreResult.rows.map((row) => ({ genre: row.genre, count: Number(row.count) })),
  };
};

type CompletedGameRow = {
  name: string;
  cover_url: string | null;
  rating: number | null;
  hours_played: number;
  completed_at: string;
  genres: string[];
};

const toWrappedGame = (row: CompletedGameRow) => ({
  name: row.name,
  coverUrl: row.cover_url,
  rating: row.rating,
  hoursPlayed: row.hours_played,
  completedAt: row.completed_at,
  genres: row.genres,
});

export const getWrapped = async (userId: string, year?: number) => {
  let selectedYear = year;
  if (selectedYear === undefined) {
    const dateResult = await query<{ year: number }>(
      "SELECT EXTRACT(YEAR FROM CURRENT_DATE)::int AS year",
    );
    selectedYear = dateResult.rows[0]!.year;
  }

  const [gamesResult, topRatedResult, genreResult] = await Promise.all([
    query<CompletedGameRow>(
      `SELECT g.name, g.cover_url, e.rating, e.hours_played::float8 AS hours_played,
              e.completed_at::text AS completed_at, g.genres
       FROM entries e
       JOIN games g ON g.id = e.game_id
       WHERE e.user_id = $1 AND e.completed_at IS NOT NULL
         AND EXTRACT(YEAR FROM e.completed_at) = $2
       ORDER BY e.completed_at DESC, e.id DESC`,
      [userId, selectedYear],
    ),
    query<CompletedGameRow>(
      `SELECT g.name, g.cover_url, e.rating, e.hours_played::float8 AS hours_played,
              e.completed_at::text AS completed_at, g.genres
       FROM entries e
       JOIN games g ON g.id = e.game_id
       WHERE e.user_id = $1 AND e.completed_at IS NOT NULL AND e.rating IS NOT NULL
         AND EXTRACT(YEAR FROM e.completed_at) = $2
       ORDER BY e.rating DESC, e.id ASC
       LIMIT 3`,
      [userId, selectedYear],
    ),
    query<{ genre: string }>(
      `SELECT genre_list.genre
       FROM entries e
       JOIN games g ON g.id = e.game_id
       CROSS JOIN LATERAL unnest(g.genres) AS genre_list(genre)
       WHERE e.user_id = $1 AND e.completed_at IS NOT NULL
         AND EXTRACT(YEAR FROM e.completed_at) = $2
       GROUP BY genre_list.genre
       ORDER BY count(*) DESC, genre_list.genre ASC
       LIMIT 1`,
      [userId, selectedYear],
    ),
  ]);

  const games = gamesResult.rows.map(toWrappedGame);
  const totalHours = Math.round(games.reduce((sum, game) => sum + game.hoursPlayed, 0) * 100) / 100;

  return {
    year: selectedYear,
    completedGames: games,
    completedCount: games.length,
    totalHoursOnCompleted: totalHours,
    topRated: topRatedResult.rows.map(toWrappedGame),
    topGenre: genreResult.rows[0]?.genre ?? null,
  };
};
