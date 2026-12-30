import { query, withTransaction } from "../db/pool.js";

type CountsRow = {
  total_entries: string;
  completed_entries: string;
  backlog_entries: string;
  following_count: string;
};

// streak_7 is intentionally not evaluated: it needs daily play-session tracking
export const awardBadges = async (userId: string): Promise<void> => {
  await withTransaction(async (client) => {
    const { rows } = await client.query<CountsRow>(
      `SELECT
         (SELECT count(*) FROM entries WHERE user_id = $1) AS total_entries,
         (SELECT count(*) FROM entries WHERE user_id = $1 AND status = 'completed') AS completed_entries,
         (SELECT count(*) FROM entries WHERE user_id = $1 AND status = 'backlog') AS backlog_entries,
         (SELECT count(*) FROM follows WHERE follower_id = $1) AS following_count`,
      [userId],
    );
    const counts = rows[0]!;
    const earned: string[] = [];
    if (Number(counts.total_entries) >= 1) earned.push("first_game");
    if (Number(counts.completed_entries) >= 1) earned.push("first_clear");
    if (Number(counts.completed_entries) >= 10) earned.push("ten_clears");
    if (Number(counts.backlog_entries) >= 100) earned.push("backlog_100");
    if (Number(counts.following_count) >= 10) earned.push("social_butterfly");

    const inserted = await client.query<{ badge_id: number }>(
      `INSERT INTO user_badges (user_id, badge_id)
       SELECT $1, b.id FROM badges b WHERE b.code = ANY($2::text[])
       ON CONFLICT DO NOTHING
       RETURNING badge_id`,
      [userId, earned],
    );
    if (inserted.rowCount && inserted.rowCount > 0) {
      await client.query("UPDATE users SET xp = xp + $2 WHERE id = $1", [
        userId,
        inserted.rowCount * 100,
      ]);
    }
  });
};

// Mutation hooks call this so a badge failure never breaks the user's request
export const awardBadgesSafely = async (userId: string): Promise<void> => {
  try {
    await awardBadges(userId);
  } catch (err) {
    console.error("Failed to award badges:", err);
  }
};

type EarnedBadgeRow = {
  code: string;
  name: string;
  description: string;
  icon: string | null;
  earned_at: Date;
};

export const listBadges = async (userId: string) => {
  await awardBadges(userId);
  const [badgesResult, xpResult] = await Promise.all([
    query<EarnedBadgeRow>(
      `SELECT b.code, b.name, b.description, b.icon, ub.earned_at
       FROM user_badges ub
       JOIN badges b ON b.id = ub.badge_id
       WHERE ub.user_id = $1
       ORDER BY ub.earned_at ASC, b.code ASC`,
      [userId],
    ),
    query<{ xp: number }>("SELECT xp FROM users WHERE id = $1", [userId]),
  ]);

  return {
    badges: badgesResult.rows.map((row) => ({
      code: row.code,
      name: row.name,
      description: row.description,
      icon: row.icon,
      earnedAt: row.earned_at,
    })),
    xp: xpResult.rows[0]?.xp ?? 0,
  };
};
