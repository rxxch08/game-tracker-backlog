import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { pool, query } from "../db/pool.js";
import { bearer, createSuffix, registerUser, type TestUser } from "../test/helpers.js";

const app = createApp();
const suffix = createSuffix();

describe("users API", () => {
  let owner: TestUser;
  let stranger: TestUser;

  const auth = (user: TestUser) => ({ Authorization: bearer(user) });

  beforeAll(async () => {
    owner = await registerUser(app, `u_owner_${suffix}`);
    stranger = await registerUser(app, `u_other_${suffix}`);
  });

  beforeEach(async () => {
    await query(
      `UPDATE users
       SET weekly_hours = 10, display_name = NULL, bio = NULL, is_public = TRUE
       WHERE id IN ($1, $2)`,
      [owner.id, stranger.id],
    );
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1 OR username LIKE $2", [
      `u_owner_${suffix}%`,
      `u_other_${suffix}%`,
    ]);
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
});
