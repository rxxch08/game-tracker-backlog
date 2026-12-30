import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { ENTRY_STATUSES } from "../schemas/entries.schemas.js";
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

const ID_RANGE_START = 9_500_000;
const ID_RANGE_END = 9_600_000;
const CATALOG: RawgFixture[] = Array.from({ length: 12 }, (_, index) => ({
  id: ID_RANGE_START + index + 1,
  slug: `profile-game-${index + 1}`,
  name: `Profile Game ${index + 1}`,
  ...(index % 2 === 0 ? { background_image: `https://example.com/game-${index + 1}.jpg` } : {}),
  ...(index % 3 === 0 ? { playtime: 10 } : {}),
}));

describe("users API", () => {
  let owner: TestUser;
  let stranger: TestUser;
  let hidden: TestUser;

  const auth = (user: TestUser) => ({ Authorization: bearer(user) });

  const addEntry = async (user: TestUser, rawgId: number, status: string, rating?: number) => {
    const created = await request(app)
      .post("/api/entries")
      .set(auth(user))
      .send({ rawgId, status });
    expect(created.status).toBe(201);
    const id = created.body.entry.id as string;
    if (rating !== undefined) {
      const rated = await request(app).patch(`/api/entries/${id}`).set(auth(user)).send({ rating });
      expect(rated.status).toBe(200);
    }
    return id;
  };

  beforeAll(async () => {
    mockRawg(CATALOG);
    owner = await registerUser(app, `u_owner_${suffix}`);
    stranger = await registerUser(app, `u_other_${suffix}`);
    hidden = await registerUser(app, `u_hidden_${suffix}`);
  });

  beforeEach(async () => {
    await query("DELETE FROM follows WHERE follower_id IN ($1, $2, $3) OR followed_id IN ($1, $2, $3)", [
      owner.id,
      stranger.id,
      hidden.id,
    ]);
    await query("DELETE FROM entries WHERE user_id IN ($1, $2, $3)", [
      owner.id,
      stranger.id,
      hidden.id,
    ]);
    await query(
      `UPDATE users
       SET weekly_hours = 10, display_name = NULL, bio = NULL, is_public = TRUE
       WHERE id IN ($1, $2, $3)`,
      [owner.id, stranger.id, hidden.id],
    );
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1", [`u_%_${suffix}`]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_END,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  describe("PATCH /api/users/me", () => {
    it("requires authentication", async () => {
      const res = await request(app).patch("/api/users/me").send({ weeklyHours: 12.5 });
      expect(res.status).toBe(401);
    });

    it("updates weeklyHours and persists it", async () => {
      const res = await request(app).patch("/api/users/me").set(auth(owner)).send({ weeklyHours: 12.5 });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: owner.id, weeklyHours: 12.5 });
      expect(JSON.stringify(res.body)).not.toContain("password");

      const me = await request(app).get("/api/auth/me").set(auth(owner));
      expect(me.body.user.weeklyHours).toBe(12.5);
    });

    it.each([0.01, 168, 7, 1.25])("accepts weeklyHours = %s", async (weeklyHours) => {
      const res = await request(app)
        .patch("/api/users/me")
        .set(auth(stranger))
        .send({ weeklyHours });
      expect(res.status).toBe(200);
      expect(res.body.user.weeklyHours).toBe(weeklyHours);
    });

    it.each([
      ["zero", { weeklyHours: 0 }],
      ["a negative value", { weeklyHours: -2 }],
      ["above 168", { weeklyHours: 168.01 }],
      ["more than 2 decimal places", { weeklyHours: 10.123 }],
      ["a string", { weeklyHours: "10" }],
      ["null", { weeklyHours: null }],
    ])("rejects %s with 400", async (_label, body) => {
      const res = await request(app).patch("/api/users/me").set(auth(owner)).send(body);
      expect(res.status).toBe(400);
    });

    it("does not change other users", async () => {
      const setStranger = await request(app)
        .patch("/api/users/me")
        .set(auth(stranger))
        .send({ weeklyHours: 15 });
      expect(setStranger.status).toBe(200);

      const res = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ weeklyHours: 20 });
      expect(res.status).toBe(200);

      const me = await request(app).get("/api/auth/me").set(auth(stranger));
      expect(me.body.user.weeklyHours).toBe(15);
    });

    it("updates displayName, bio and isPublic together", async () => {
      const res = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ displayName: "  Player One  ", bio: "  Speedrunner  ", isPublic: false });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({
        displayName: "Player One",
        bio: "Speedrunner",
        isPublic: false,
        weeklyHours: 10,
      });

      const me = await request(app).get("/api/auth/me").set(auth(owner));
      expect(me.body.user).toMatchObject({
        displayName: "Player One",
        bio: "Speedrunner",
        isPublic: false,
      });
    });

    it("clears displayName and bio with null", async () => {
      const set = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ displayName: "Player One", bio: "Speedrunner", isPublic: false });
      expect(set.status).toBe(200);

      const cleared = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ displayName: null, bio: null, isPublic: true });
      expect(cleared.status).toBe(200);
      expect(cleared.body.user).toMatchObject({
        displayName: null,
        bio: null,
        isPublic: true,
      });
    });

    it.each([
      ["an empty displayName", { displayName: "" }],
      ["a displayName over 50 characters", { displayName: "a".repeat(51) }],
      ["an empty bio", { bio: " " }],
      ["a bio over 280 characters", { bio: "b".repeat(281) }],
      ["a non-boolean isPublic", { isPublic: "true" }],
      ["null weeklyHours", { weeklyHours: null }],
      ["null isPublic", { isPublic: null }],
      ["an unknown field", { displayName: "Player One", xp: 999 }],
      ["an empty body", {}],
    ])("rejects %s with 400", async (_label, body) => {
      const res = await request(app).patch("/api/users/me").set(auth(owner)).send(body);
      expect(res.status).toBe(400);
    });

    it("accepts the maximum lengths", async () => {
      const displayName = "a".repeat(50);
      const bio = "b".repeat(280);
      const res = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ displayName, bio });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ displayName, bio });
    });
  });

  describe("GET /api/users/:username", () => {
    it("does not conflict with PATCH /api/users/me", async () => {
      const unauthenticated = await request(app).patch("/api/users/me").send({ isPublic: false });
      expect(unauthenticated.status).toBe(401);

      const authenticated = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ isPublic: false });
      expect(authenticated.status).toBe(200);

      const getMe = await request(app).get("/api/users/me");
      expect(getMe.status).toBe(404);
    });

    it("returns a public profile without authentication or sensitive fields", async () => {
      const set = await request(app)
        .patch("/api/users/me")
        .set(auth(owner))
        .send({ displayName: "Player One", bio: "Speedrunner" });
      expect(set.status).toBe(200);

      const res = await request(app).get(`/api/users/${owner.username.toUpperCase()}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        username: owner.username,
        displayName: "Player One",
        bio: "Speedrunner",
        gameCounts: Object.fromEntries(ENTRY_STATUSES.map((status) => [status, 0])),
        followers: 0,
        following: 0,
        recentEntries: [],
      });

      const serialized = JSON.stringify(res.body);
      for (const forbidden of [owner.id, "email", "password", "weeklyHours", "weekly_hours"]) {
        expect(serialized).not.toContain(forbidden);
      }
    });

    it("returns the same 404 for private and unknown profiles", async () => {
      await query("UPDATE users SET is_public = FALSE WHERE id = $1", [owner.id]);
      const privateRes = await request(app).get(`/api/users/${owner.username}`);
      const missingRes = await request(app).get("/api/users/nobody_here_xyz");

      expect(privateRes.status).toBe(404);
      expect(missingRes.status).toBe(404);
      expect(privateRes.body).toEqual(missingRes.body);
    });

    it("reports game counts per status and the 10 most recently updated entries", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 11; i++) {
        ids.push(await addEntry(owner, CATALOG[i]!.id, ENTRY_STATUSES[i % 4]!));
      }
      await request(app).patch(`/api/entries/${ids[0]}`).set(auth(owner)).send({ rating: 9 });
      // Give each entry a distinct, known update time to make the ordering deterministic
      for (let i = 0; i < ids.length; i++) {
        await query("UPDATE entries SET updated_at = $2::timestamptz WHERE id = $1", [
          ids[i],
          new Date(Date.now() - i * 60_000),
        ]);
      }
      await addEntry(stranger, CATALOG[11]!.id, "completed");

      const res = await request(app).get(`/api/users/${owner.username}`);
      expect(res.status).toBe(200);
      expect(res.body.gameCounts).toEqual({
        backlog: 3,
        playing: 3,
        completed: 3,
        dropped: 2,
      });
      expect(res.body.recentEntries).toHaveLength(10);
      expect(res.body.recentEntries.map((entry: { name: string }) => entry.name)).toEqual(
        CATALOG.slice(0, 10).map((game) => game.name),
      );
      expect(res.body.recentEntries[0]).toEqual({
        name: CATALOG[0]!.name,
        coverUrl: "https://example.com/game-1.jpg",
        status: "backlog",
        rating: 9,
      });
    });

    it("counts only public followers and followed profiles", async () => {
      await query("UPDATE users SET is_public = FALSE WHERE id = $1", [hidden.id]);
      await query(
        `INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2), ($3, $2), ($2, $1), ($2, $3)`,
        [stranger.id, owner.id, hidden.id],
      );

      const res = await request(app).get(`/api/users/${owner.username}`);
      expect(res.status).toBe(200);
      expect(res.body.followers).toBe(1);
      expect(res.body.following).toBe(1);
    });
  });
});
