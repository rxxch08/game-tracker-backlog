import { query } from "../db/pool.js";
import { ENTRY_STATUSES, type EntryStatus } from "../schemas/entries.schemas.js";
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

type ProfileRow = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  is_public: boolean;
};

type StatusCountRow = { status: EntryStatus; count: string };
type FollowCountsRow = { followers: string; following: string };
type RecentEntryRow = {
  name: string;
  cover_url: string | null;
  status: EntryStatus;
  rating: number | null;
};

export type PublicProfile = {
  username: string;
  displayName: string | null;
  bio: string | null;
  gameCounts: Record<EntryStatus, number>;
  followers: number;
  following: number;
  recentEntries: {
    name: string;
    coverUrl: string | null;
    status: EntryStatus;
    rating: number | null;
  }[];
};

export const getPublicProfile = async (username: string): Promise<PublicProfile> => {
  const profileResult = await query<ProfileRow>(
    "SELECT id, username, display_name, bio, is_public FROM users WHERE username = $1",
    [username],
  );
  const profile = profileResult.rows[0];
  // Private and missing profiles return the exact same error
  if (!profile || !profile.is_public) {
    throw notFound("User not found");
  }

  const [countsResult, followsResult, recentResult] = await Promise.all([
    query<StatusCountRow>(
      "SELECT status, count(*) FROM entries WHERE user_id = $1 GROUP BY status",
      [profile.id],
    ),
    query<FollowCountsRow>(
      `SELECT
         (SELECT count(*) FROM follows f JOIN users u ON u.id = f.follower_id
          WHERE f.followed_id = $1 AND u.is_public = true) AS followers,
         (SELECT count(*) FROM follows f JOIN users u ON u.id = f.followed_id
          WHERE f.follower_id = $1 AND u.is_public = true) AS following`,
      [profile.id],
    ),
    query<RecentEntryRow>(
      `SELECT g.name, g.cover_url, e.status, e.rating
       FROM entries e
       JOIN games g ON g.id = e.game_id
       WHERE e.user_id = $1
       ORDER BY e.updated_at DESC, e.id DESC
       LIMIT 10`,
      [profile.id],
    ),
  ]);

  const gameCounts = Object.fromEntries(
    ENTRY_STATUSES.map((status) => [status, 0]),
  ) as Record<EntryStatus, number>;
  for (const row of countsResult.rows) {
    gameCounts[row.status] = Number(row.count);
  }
  const followCounts = followsResult.rows[0]!;

  return {
    username: profile.username,
    displayName: profile.display_name,
    bio: profile.bio,
    gameCounts,
    followers: Number(followCounts.followers),
    following: Number(followCounts.following),
    recentEntries: recentResult.rows.map((row) => ({
      name: row.name,
      coverUrl: row.cover_url,
      status: row.status,
      rating: row.rating,
    })),
  };
};
