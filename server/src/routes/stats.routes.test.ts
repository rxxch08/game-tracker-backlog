import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { DEFAULT_PLAYTIME_HOURS } from "../config/backlog.js";
import { pool, query } from "../db/pool.js";
import {
  bearer,
  createSuffix,
  mockRawg,
  registerUser,
  type RawgFixture,
  type TestUser,
} from "../test/helpers.js";

const app = createApp();
const suffix = createSuffix();

const ID_RANGE_START = 9_300_000;
const ID_RANGE_END = 9_400_000;
const LONG = 9_300_001;
const SHORT = 9_300_002;
const NO_DATA = 9_300_003;
const DONE = 9_300_004;
const DROPPED = 9_300_005;
const GENRE_A = 9_300_011;
const GENRE_B = 9_300_012;
const GENRE_C = 9_300_013;
const GENRE_D = 9_300_014;
const GENRE_E = 9_300_015;
const GENRE_F = 9_300_016;
const GENRE_G = 9_300_017;
const genreFixture = (id: number, genres: string[]): RawgFixture => ({
  id,
  slug: `stats-genre-${id}`,
  name: `Stats Genre ${id}`,
  genres: genres.map((name) => ({ name })),
});

const CATALOG: RawgFixture[] = [
  { id: LONG, slug: "stats-long", name: "Stats Long", playtime: 20 },
  { id: SHORT, slug: "stats-short", name: "Stats Short", playtime: 10 },
  { id: NO_DATA, slug: "stats-no-data", name: "Stats No Data" },
  { id: DONE, slug: "stats-done", name: "Stats Done", playtime: 100 },
  { id: DROPPED, slug: "stats-dropped", name: "Stats Dropped", playtime: 50 },
  genreFixture(GENRE_A, ["RPG", "Action"]),
  genreFixture(GENRE_B, ["RPG", "Strategy"]),
  genreFixture(GENRE_C, ["Action", "Indie"]),
  genreFixture(GENRE_D, ["RPG", "Strategy"]),
  genreFixture(GENRE_E, ["Puzzle"]),
  genreFixture(GENRE_F, ["Racing"]),
  genreFixture(GENRE_G, ["Simulation"]),
];

const expectedDate = async (days: number) => {
  const { rows } = await query<{ clear_date: string }>(
    "SELECT (CURRENT_DATE + $1::int)::text AS clear_date",
    [days],
  );
  return rows[0]!.clear_date;
};

describe("stats API", () => {
  let user: TestUser;
  let other: TestUser;

  const auth = (u: TestUser) => ({ Authorization: bearer(u) });

  const add = async (
    u: TestUser,
    rawgId: number,
    status: string,
    hoursPlayed = 0,
    rating?: number,
  ) => {
    const created = await request(app)
      .post("/api/entries")
      .set(auth(u))
      .send({ rawgId, status });
    expect(created.status).toBe(201);
    const id = created.body.entry.id as string;
    const patch: { hoursPlayed?: number; rating?: number } = {};
    if (hoursPlayed > 0) patch.hoursPlayed = hoursPlayed;
    if (rating !== undefined) patch.rating = rating;
    if (Object.keys(patch).length > 0) {
      const updated = await request(app).patch(`/api/entries/${id}`).set(auth(u)).send(patch);
      expect(updated.status).toBe(200);
    }
  };

  beforeAll(async () => {
    mockRawg(CATALOG);
    user = await registerUser(app, `stats_user_${suffix}`);
    other = await registerUser(app, `stats_other_${suffix}`);
  });

  beforeEach(async () => {
    await query("DELETE FROM entries WHERE user_id IN ($1, $2)", [user.id, other.id]);
    await query("UPDATE users SET weekly_hours = 10 WHERE id IN ($1, $2)", [user.id, other.id]);
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1", [`stats_%_${suffix}`]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_END,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  describe("GET /api/stats/clear-date", () => {
    it("requires authentication", async () => {
      const res = await request(app).get("/api/stats/clear-date");
      expect(res.status).toBe(401);
    });

    it("returns a null clearDate for an empty backlog", async () => {
      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: null,
        remainingHours: 0,
        weeklyHours: 10,
        gameCount: 0,
        estimatedGameCount: 0,
      });
    });

    it("computes the clear date from playtime and hours played, clamped at zero", async () => {
      await add(user, LONG, "backlog", 5);
      await add(user, SHORT, "playing", 12);

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: await expectedDate(11),
        remainingHours: 15,
        weeklyHours: 10,
        gameCount: 2,
        estimatedGameCount: 0,
      });
    });

    it("uses the shared default playtime when RAWG has no duration", async () => {
      expect(DEFAULT_PLAYTIME_HOURS).toBe(10);
      await add(user, NO_DATA, "backlog", 2);
      await add(user, LONG, "playing");

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: await expectedDate(20),
        remainingHours: DEFAULT_PLAYTIME_HOURS - 2 + 20,
        weeklyHours: 10,
        gameCount: 2,
        estimatedGameCount: 1,
      });
    });

    it("ignores completed and dropped entries", async () => {
      await add(user, DONE, "completed");
      await add(user, DROPPED, "dropped");
      await add(user, SHORT, "playing", 2);

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: await expectedDate(6),
        remainingHours: 8,
        weeklyHours: 10,
        gameCount: 1,
        estimatedGameCount: 0,
      });
    });

    it("only counts the current user's entries", async () => {
      await add(other, DONE, "backlog");
      await add(user, SHORT, "backlog");

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ remainingHours: 10, gameCount: 1, estimatedGameCount: 0 });
    });

    it("returns a null clearDate when no hours remain", async () => {
      await add(user, SHORT, "playing", 10);
      await add(user, NO_DATA, "backlog", 15);

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: null,
        remainingHours: 0,
        weeklyHours: 10,
        gameCount: 2,
        estimatedGameCount: 1,
      });
    });

    it("takes the user's weeklyHours into account", async () => {
      const updated = await request(app)
        .patch("/api/users/me")
        .set(auth(user))
        .send({ weeklyHours: 20 });
      expect(updated.status).toBe(200);
      await add(user, LONG, "backlog");

      const res = await request(app).get("/api/stats/clear-date").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        clearDate: await expectedDate(7),
        remainingHours: 20,
        weeklyHours: 20,
        gameCount: 1,
        estimatedGameCount: 0,
      });
    });
  });

  describe("GET /api/stats", () => {
    it("requires authentication", async () => {
      const res = await request(app).get("/api/stats");
      expect(res.status).toBe(401);
    });

    it("returns empty stats for an empty backlog", async () => {
      const res = await request(app).get("/api/stats").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        gameCounts: { backlog: 0, playing: 0, completed: 0, dropped: 0 },
        totalHours: 0,
        averageRating: null,
        completionRate: 0,
        topGenres: [],
      });
    });

    it("computes counts, hours, average rating, completion rate and top 5 genres", async () => {
      await add(user, GENRE_A, "backlog", 4, 8);
      await add(user, GENRE_B, "playing", 2, 10);
      await add(user, GENRE_C, "completed", 12, 6);
      await add(user, GENRE_D, "completed", 3);
      await add(user, GENRE_E, "dropped", 1, 4);
      await add(user, GENRE_F, "backlog");
      await add(user, GENRE_G, "backlog");

      const res = await request(app).get("/api/stats").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        gameCounts: { backlog: 3, playing: 1, completed: 2, dropped: 1 },
        totalHours: 22,
        averageRating: 7,
        completionRate: 2 / 7,
        topGenres: [
          { genre: "RPG", count: 3 },
          { genre: "Action", count: 2 },
          { genre: "Strategy", count: 2 },
          { genre: "Indie", count: 1 },
          { genre: "Puzzle", count: 1 },
        ],
      });
    });

    it("only includes the current user's entries", async () => {
      await add(other, GENRE_A, "completed", 10, 10);
      await add(user, GENRE_B, "backlog", 1, 5);

      const res = await request(app).get("/api/stats").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        gameCounts: { backlog: 1, playing: 0, completed: 0, dropped: 0 },
        totalHours: 1,
        averageRating: 5,
        completionRate: 0,
        topGenres: [
          { genre: "RPG", count: 1 },
          { genre: "Strategy", count: 1 },
        ],
      });
    });
  });

  describe("GET /api/stats/wrapped", () => {
    const addCompleted = async (
      u: TestUser,
      rawgId: number,
      hoursPlayed: number,
      rating: number | undefined,
      completedAt: string,
    ) => {
      const created = await request(app)
        .post("/api/entries")
        .set(auth(u))
        .send({ rawgId, status: "backlog" });
      expect(created.status).toBe(201);
      const id = created.body.entry.id as string;
      const patch: {
        status: string;
        hoursPlayed: number;
        rating?: number;
        startedAt: string;
        completedAt: string;
      } = {
        status: "completed",
        hoursPlayed,
        startedAt: completedAt,
        completedAt,
      };
      if (rating !== undefined) patch.rating = rating;
      const updated = await request(app).patch(`/api/entries/${id}`).set(auth(u)).send(patch);
      expect(updated.status).toBe(200);
    };

    it("requires authentication", async () => {
      const res = await request(app).get("/api/stats/wrapped");
      expect(res.status).toBe(401);
    });

    it.each(["year=abc", "year=0", "year=1969", "year=10000", "year="])(
      "rejects invalid year (%s) with 400",
      async (queryString) => {
        const res = await request(app).get(`/api/stats/wrapped?${queryString}`).set(auth(user));
        expect(res.status).toBe(400);
      },
    );

    it("returns empty values for a year without completed games", async () => {
      await add(user, GENRE_A, "playing");
      await addCompleted(other, GENRE_B, 10, 10, "2026-02-01");

      const res = await request(app).get("/api/stats/wrapped?year=2026").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        year: 2026,
        completedGames: [],
        completedCount: 0,
        totalHoursOnCompleted: 0,
        topRated: [],
        topGenre: null,
      });
    });

    it("defaults to the year of CURRENT_DATE from the database", async () => {
      const { rows } = await query<{ today: string }>("SELECT CURRENT_DATE::text AS today");
      const today = rows[0]!.today;
      const currentYear = Number(today.slice(0, 4));
      await addCompleted(user, GENRE_A, 3, 8, today);

      const res = await request(app).get("/api/stats/wrapped").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body.year).toBe(currentYear);
      expect(res.body.completedCount).toBe(1);
      expect(res.body.totalHoursOnCompleted).toBe(3);
      expect(res.body.completedGames[0].completedAt).toBe(today);
    });

    it("summarizes games completed in the requested year", async () => {
      await addCompleted(user, GENRE_A, 12, 9, "2026-01-10");
      await addCompleted(user, GENRE_B, 5, 10, "2026-03-05");
      await addCompleted(user, GENRE_C, 8, 7, "2026-06-20");
      await addCompleted(user, GENRE_D, 4, undefined, "2026-09-01");
      await addCompleted(user, GENRE_E, 6, 9, "2026-11-11");
      await addCompleted(user, GENRE_F, 50, 10, "2025-12-31");
      await add(user, GENRE_G, "playing");
      await addCompleted(other, LONG, 99, 10, "2026-04-01");

      const res = await request(app).get("/api/stats/wrapped?year=2026").set(auth(user));
      expect(res.status).toBe(200);
      expect(res.body.completedCount).toBe(5);
      expect(res.body.totalHoursOnCompleted).toBe(35);
      expect(res.body.topGenre).toBe("RPG");
      expect(res.body.completedGames.map((game: { name: string }) => game.name)).toEqual([
        "Stats Genre 9300015",
        "Stats Genre 9300014",
        "Stats Genre 9300013",
        "Stats Genre 9300012",
        "Stats Genre 9300011",
      ]);
      expect(res.body.completedGames[0]).toEqual({
        name: "Stats Genre 9300015",
        coverUrl: null,
        rating: 9,
        hoursPlayed: 6,
        completedAt: "2026-11-11",
        genres: ["Puzzle"],
      });
      expect(res.body.topRated.map((game: { name: string }) => game.name)).toEqual([
        "Stats Genre 9300012",
        "Stats Genre 9300011",
        "Stats Genre 9300015",
      ]);
    });
  });
});
