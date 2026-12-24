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

const CATALOG: RawgFixture[] = [
  { id: LONG, slug: "stats-long", name: "Stats Long", playtime: 20 },
  { id: SHORT, slug: "stats-short", name: "Stats Short", playtime: 10 },
  { id: NO_DATA, slug: "stats-no-data", name: "Stats No Data" },
  { id: DONE, slug: "stats-done", name: "Stats Done", playtime: 100 },
  { id: DROPPED, slug: "stats-dropped", name: "Stats Dropped", playtime: 50 },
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

  const add = async (u: TestUser, rawgId: number, status: string, hoursPlayed = 0) => {
    const created = await request(app)
      .post("/api/entries")
      .set(auth(u))
      .send({ rawgId, status });
    expect(created.status).toBe(201);
    const id = created.body.entry.id as string;
    if (hoursPlayed > 0) {
      const updated = await request(app)
        .patch(`/api/entries/${id}`)
        .set(auth(u))
        .send({ hoursPlayed });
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
});
