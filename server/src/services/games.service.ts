import { query } from "../db/pool.js";
import { getRawgGame, searchRawgGames, type GameData } from "./rawg.service.js";

// A cached game row is refreshed from RAWG when it is older than this
const GAME_CACHE_MAX_AGE_DAYS = 30;

export const upsertGame = async (game: GameData): Promise<string> => {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO games
       (rawg_id, slug, name, cover_url, released, rating, metacritic, playtime_hours, genres, platforms, fetched_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
     ON CONFLICT (rawg_id) DO UPDATE SET
       slug = EXCLUDED.slug,
       name = EXCLUDED.name,
       cover_url = EXCLUDED.cover_url,
       released = EXCLUDED.released,
       rating = EXCLUDED.rating,
       metacritic = EXCLUDED.metacritic,
       playtime_hours = EXCLUDED.playtime_hours,
       genres = EXCLUDED.genres,
       platforms = EXCLUDED.platforms,
       fetched_at = now()
     RETURNING id`,
    [
      game.rawgId,
      game.slug,
      game.name,
      game.coverUrl,
      game.released,
      game.rating,
      game.metacritic,
      game.playtimeHours,
      game.genres,
      game.platforms,
    ],
  );
  return rows[0]!.id;
};

// Returns our internal id for a RAWG game, fetching and caching it in Postgres if needed.
// The client only sends a rawgId: game data always comes from RAWG, never from the client.
export const ensureGame = async (rawgId: number): Promise<string> => {
  const { rows } = await query<{ id: string; is_fresh: boolean }>(
    `SELECT id, fetched_at > now() - make_interval(days => $2) AS is_fresh
     FROM games WHERE rawg_id = $1`,
    [rawgId, GAME_CACHE_MAX_AGE_DAYS],
  );
  const cached = rows[0];

  if (cached?.is_fresh) {
    return cached.id;
  }

  try {
    return await upsertGame(await getRawgGame(rawgId));
  } catch (err) {
    // A stale copy is better than failing when RAWG is down
    if (cached) {
      return cached.id;
    }
    throw err;
  }
};

export const searchGames = async (userId: string, text: string, page: number) => {
  const { games, total, hasNext } = await searchRawgGames(text, page);

  // Tell the client which results are already in the user's list
  const entryIdByRawgId = new Map<number, string>();
  if (games.length > 0) {
    const { rows } = await query<{ rawg_id: number; entry_id: string }>(
      `SELECT g.rawg_id, e.id AS entry_id
       FROM entries e
       JOIN games g ON g.id = e.game_id
       WHERE e.user_id = $1 AND g.rawg_id = ANY($2::int[])`,
      [userId, games.map((game) => game.rawgId)],
    );
    for (const row of rows) {
      entryIdByRawgId.set(row.rawg_id, row.entry_id);
    }
  }

  return {
    results: games.map((game) => ({ ...game, entryId: entryIdByRawgId.get(game.rawgId) ?? null })),
    total,
    page,
    hasNext,
  };
};