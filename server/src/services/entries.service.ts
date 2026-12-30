import { query, withTransaction } from "../db/pool.js";
import type {
  CreateEntryInput,
  EntryStatus,
  ListEntriesQuery,
  UpdateEntryInput,
} from "../schemas/entries.schemas.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { awardBadgesSafely } from "./badges.service.js";
import { ensureGame } from "./games.service.js";

type EntryRow = {
  id: string;
  status: EntryStatus;
  rating: number | null;
  hours_played: number;
  review: string | null;
  platform: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: Date;
  updated_at: Date;
  game_id: string;
  rawg_id: number;
  slug: string;
  name: string;
  cover_url: string | null;
  released: string | null;
  game_rating: number | null;
  metacritic: number | null;
  playtime_hours: number | null;
  genres: string[];
  platforms: string[];
};

export type Entry = {
  id: string;
  status: EntryStatus;
  rating: number | null;
  hoursPlayed: number;
  review: string | null;
  platform: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: Date;
  updatedAt: Date;
  game: {
    id: string;
    rawgId: number;
    slug: string;
    name: string;
    coverUrl: string | null;
    released: string | null;
    rating: number | null;
    metacritic: number | null;
    playtimeHours: number | null;
    genres: string[];
    platforms: string[];
  };
};

// Dates are cast to text ("YYYY-MM-DD") because the pg driver would turn them into
// JavaScript Dates in the server's timezone, which can shift the day. NUMERIC columns
// are cast to float8 because pg returns them as strings otherwise.
const ENTRY_SELECT = `
  SELECT
    e.id, e.status, e.rating, e.hours_played::float8 AS hours_played, e.review, e.platform,
    e.started_at::text AS started_at, e.completed_at::text AS completed_at,
    e.created_at, e.updated_at,
    g.id AS game_id, g.rawg_id, g.slug, g.name, g.cover_url, g.released::text AS released,
    g.rating::float8 AS game_rating, g.metacritic, g.playtime_hours, g.genres, g.platforms
  FROM entries e
  JOIN games g ON g.id = e.game_id`;

const toEntry = (row: EntryRow): Entry => ({
  id: row.id,
  status: row.status,
  rating: row.rating,
  hoursPlayed: row.hours_played,
  review: row.review,
  platform: row.platform,
  startedAt: row.started_at,
  completedAt: row.completed_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  game: {
    id: row.game_id,
    rawgId: row.rawg_id,
    slug: row.slug,
    name: row.name,
    coverUrl: row.cover_url,
    released: row.released,
    rating: row.game_rating,
    metacritic: row.metacritic,
    playtimeHours: row.playtime_hours,
    genres: row.genres,
    platforms: row.platforms,
  },
});

// Every query is scoped by user_id: someone else's entry looks exactly like a missing one (404)
export const getEntry = async (userId: string, entryId: string): Promise<Entry> => {
  const { rows } = await query<EntryRow>(`${ENTRY_SELECT} WHERE e.id = $1 AND e.user_id = $2`, [
    entryId,
    userId,
  ]);
  const row = rows[0];
  if (!row) {
    throw notFound("Entry not found");
  }
  return toEntry(row);
};

export const createEntry = async (userId: string, input: CreateEntryInput): Promise<Entry> => {
  const gameId = await ensureGame(input.rawgId);

  // Starting or finishing a game on creation fills the matching dates automatically
  const startedNow = input.status === "playing" || input.status === "completed";
  const completedNow = input.status === "completed";

  const { rows } = await query<{ id: string }>(
    `INSERT INTO entries (user_id, game_id, status, platform, started_at, completed_at)
     VALUES (
       $1, $2, $3, $4,
       CASE WHEN $5::boolean THEN CURRENT_DATE END,
       CASE WHEN $6::boolean THEN CURRENT_DATE END
     )
     ON CONFLICT (user_id, game_id) DO NOTHING
     RETURNING id`,
    [userId, gameId, input.status, input.platform ?? null, startedNow, completedNow],
  );

  const created = rows[0];
  if (!created) {
    throw conflict("This game is already in your list");
  }
  const entry = await getEntry(userId, created.id);
  await awardBadgesSafely(userId);
  return entry;
};

const SORT_COLUMNS = {
  added: "e.created_at",
  updated: "e.updated_at",
  name: "g.name",
  rating: "e.rating",
  hours: "e.hours_played",
} as const;

// "%" and "_" are wildcards in LIKE: escape them so the search text is taken literally
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

export const listEntries = async (userId: string, filters: ListEntriesQuery) => {
  const params: unknown[] = [userId];
  const conditions = ["e.user_id = $1"];
  // Registers a value as a query parameter and returns its placeholder ("$2", "$3", ...)
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.status) {
    conditions.push(`e.status = ${bind(filters.status)}`);
  }
  if (filters.platform) {
    conditions.push(`e.platform = ${bind(filters.platform)}`);
  }
  if (filters.genre) {
    conditions.push(`${bind(filters.genre)} = ANY(g.genres)`);
  }
  if (filters.q) {
    conditions.push(`g.name ILIKE ${bind(`%${escapeLike(filters.q)}%`)}`);
  }

  const where = conditions.join(" AND ");

  const countResult = await query<{ count: string }>(
    `SELECT count(*) FROM entries e JOIN games g ON g.id = e.game_id WHERE ${where}`,
    params,
  );

  // The column and direction come from fixed maps, never from raw user input.
  // The final "e.id" keeps pagination stable when many rows share the same sort value.
  const sortColumn = SORT_COLUMNS[filters.sort];
  const direction = filters.order === "asc" ? "ASC" : "DESC";
  const limitPlaceholder = bind(filters.limit);
  const offsetPlaceholder = bind((filters.page - 1) * filters.limit);

  const { rows } = await query<EntryRow>(
    `${ENTRY_SELECT}
     WHERE ${where}
     ORDER BY ${sortColumn} ${direction} NULLS LAST, e.id DESC
     LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
    params,
  );

  return {
    entries: rows.map(toEntry),
    total: Number(countResult.rows[0]!.count),
    page: filters.page,
    limit: filters.limit,
  };
};

const UPDATABLE_COLUMNS = {
  status: "status",
  rating: "rating",
  hoursPlayed: "hours_played",
  review: "review",
  platform: "platform",
  startedAt: "started_at",
  completedAt: "completed_at",
} as const;

type CurrentDatesRow = {
  status: EntryStatus;
  started_at: string | null;
  completed_at: string | null;
  today: string;
};

export const updateEntry = async (
  userId: string,
  entryId: string,
  input: UpdateEntryInput,
): Promise<Entry> => {
  await withTransaction(async (client) => {
    const { rows } = await client.query<CurrentDatesRow>(
      `SELECT status, started_at::text AS started_at, completed_at::text AS completed_at,
              CURRENT_DATE::text AS today
       FROM entries WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [entryId, userId],
    );
    const current = rows[0];
    if (!current) {
      throw notFound("Entry not found");
    }

    const leavesCompleted =
      current.status === "completed" && input.status !== undefined && input.status !== "completed";

    const finalStartedAt =
      input.startedAt !== undefined
        ? input.startedAt
        : (input.status === "playing" || input.status === "completed") && current.started_at === null
          ? current.today
          : current.started_at;

    const finalCompletedAt =
      input.completedAt !== undefined
        ? input.completedAt
        : input.status === "completed"
          ? (current.completed_at ?? current.today)
          : leavesCompleted
            ? null
            : current.completed_at;

    const datesRelevant =
      input.status !== undefined || input.startedAt !== undefined || input.completedAt !== undefined;
    if (datesRelevant && finalCompletedAt && finalStartedAt && finalCompletedAt < finalStartedAt) {
      throw badRequest("completedAt cannot be before startedAt");
    }

    const params: unknown[] = [];
    const assignments: string[] = [];
    const set = (column: string, value: unknown) => {
      params.push(value);
      assignments.push(`${column} = $${params.length}`);
    };

    // Only fields present in the request are updated; null clears a nullable field
    for (const [field, column] of Object.entries(UPDATABLE_COLUMNS)) {
      const value = input[field as keyof typeof UPDATABLE_COLUMNS];
      if (value !== undefined) {
        set(column, value);
      }
    }

    if (input.startedAt === undefined && finalStartedAt !== current.started_at) {
      set("started_at", finalStartedAt);
    }
    if (input.completedAt === undefined && finalCompletedAt !== current.completed_at) {
      set("completed_at", finalCompletedAt);
    }

    params.push(entryId, userId);
    const updated = await client.query<{ id: string }>(
      `UPDATE entries
       SET ${assignments.join(", ")}, updated_at = now()
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING id`,
      params,
    );

    if (!updated.rows[0]) {
      throw notFound("Entry not found");
    }
  });

  await awardBadgesSafely(userId);
  return getEntry(userId, entryId);
};

export const deleteEntry = async (userId: string, entryId: string) => {
  const { rows } = await query<{ id: string }>(
    "DELETE FROM entries WHERE id = $1 AND user_id = $2 RETURNING id",
    [entryId, userId],
  );
  if (!rows[0]) {
    throw notFound("Entry not found");
  }
};