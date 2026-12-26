import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { pool, query } from "../db/pool.js";
import { bearer, createSuffix, registerUser, type TestUser } from "../test/helpers.js";

const app = createApp();
const suffix = createSuffix();

describe("follows API", () => {
  let main: TestUser;
  let other: TestUser;
  let extra: TestUser;
  let hidden: TestUser;
  const ids: string[] = [];

  const auth = (user: TestUser) => ({ Authorization: bearer(user) });
  const follow = (user: TestUser, username: string) =>
    request(app).put(`/api/users/${username}/follow`).set(auth(user));
  const unfollow = (user: TestUser, username: string) =>
    request(app).delete(`/api/users/${username}/follow`).set(auth(user));
  const profile = (username: string) => request(app).get(`/api/users/${username}`);
  const list = (username: string, kind: "followers" | "following", queryString = "") =>
    request(app).get(`/api/users/${username}/${kind}${queryString ? `?${queryString}` : ""}`);

  beforeAll(async () => {
    main = await registerUser(app, `f_main_${suffix}`);
    other = await registerUser(app, `f_other_${suffix}`);
    extra = await registerUser(app, `f_extra_${suffix}`);
    hidden = await registerUser(app, `f_hidden_${suffix}`);
    ids.push(main.id, other.id, extra.id, hidden.id);
  });

  beforeEach(async () => {
    await query("DELETE FROM follows WHERE follower_id IN ($1, $2, $3, $4) OR followed_id IN ($1, $2, $3, $4)", ids);
    await query(
      "UPDATE users SET is_public = TRUE, display_name = NULL, bio = NULL WHERE id IN ($1, $2, $3, $4)",
      ids,
    );
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1", [`f_%_${suffix}`]);
    await pool.end();
  });

  it.each([
    ["PUT", "/follow"],
    ["DELETE", "/follow"],
  ])("requires authentication on %s /api/users/:username%s", async (method, suffixPath) => {
    const res =
      method === "PUT"
        ? await request(app).put(`/api/users/${other.username}${suffixPath}`)
        : await request(app).delete(`/api/users/${other.username}${suffixPath}`);
    expect(res.status).toBe(401);
  });

  it("rejects following yourself with 400", async () => {
    expect((await follow(main, main.username)).status).toBe(400);
    await query("UPDATE users SET is_public = FALSE WHERE id = $1", [main.id]);
    expect((await follow(main, main.username)).status).toBe(400);
  });

  it("returns 404 for unknown and private targets", async () => {
    expect((await follow(main, "no_such_player_xyz")).status).toBe(404);
    await query("UPDATE users SET is_public = FALSE WHERE id = $1", [other.id]);
    expect((await follow(main, other.username)).status).toBe(404);

    await query("UPDATE users SET is_public = TRUE WHERE id = $1", [other.id]);
    expect((await follow(main, other.username.toUpperCase())).status).toBe(204);
  });

  it("follows idempotently", async () => {
    expect((await follow(main, other.username)).status).toBe(204);
    expect((await follow(main, other.username)).status).toBe(204);

    const mainProfile = await profile(main.username);
    const otherProfile = await profile(other.username);
    expect(mainProfile.body.following).toBe(1);
    expect(otherProfile.body.followers).toBe(1);

    const { rows } = await query<{ count: string }>(
      "SELECT count(*) FROM follows WHERE follower_id IN ($1, $2, $3, $4)",
      ids,
    );
    expect(Number(rows[0]!.count)).toBe(1);
  });

  it("unfollows idempotently, even when the target became private", async () => {
    expect((await follow(main, other.username)).status).toBe(204);
    await query("UPDATE users SET is_public = FALSE WHERE id = $1", [other.id]);

    expect((await unfollow(main, other.username)).status).toBe(204);
    expect((await unfollow(main, other.username)).status).toBe(204);
    expect((await unfollow(main, "no_such_player_xyz")).status).toBe(204);

    const { rows } = await query<{ count: string }>(
      "SELECT count(*) FROM follows WHERE follower_id IN ($1, $2, $3, $4) OR followed_id IN ($1, $2, $3, $4)",
      ids,
    );
    expect(Number(rows[0]!.count)).toBe(0);
  });

  it("lists only public profiles with pagination, matching the profile counters", async () => {
    await query("UPDATE users SET is_public = FALSE WHERE id = $1", [hidden.id]);
    await query(
      `INSERT INTO follows (follower_id, followed_id) VALUES
         ($1, $2), ($1, $4), ($2, $1), ($3, $1), ($4, $1)`,
      [main.id, other.id, extra.id, hidden.id],
    );
    const named = await request(app)
      .patch("/api/users/me")
      .set(auth(other))
      .send({ displayName: "Other Player", bio: "Hello" });
    expect(named.status).toBe(200);

    const page1 = await list(main.username, "followers", "limit=1&page=1");
    const page2 = await list(main.username, "followers", "limit=1&page=2");
    expect(page1.status).toBe(200);
    expect(page2.status).toBe(200);
    expect(page1.body.total).toBe(2);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(1);
    const allFollowers = [...page1.body.users, ...page2.body.users];
    expect(allFollowers).toHaveLength(2);
    expect(allFollowers).toEqual(
      expect.arrayContaining([
        { username: other.username, displayName: "Other Player", bio: "Hello" },
        { username: extra.username, displayName: null, bio: null },
      ]),
    );

    const following = await list(main.username, "following");
    expect(following.status).toBe(200);
    expect(following.body).toEqual({
      users: [{ username: other.username, displayName: "Other Player", bio: "Hello" }],
      total: 1,
      page: 1,
      limit: 50,
    });
    expect(JSON.stringify(following.body)).not.toContain("email");
    expect(JSON.stringify(following.body)).not.toContain("weeklyHours");

    const mainProfile = await profile(main.username);
    expect(mainProfile.body.followers).toBe(page1.body.total);
    expect(mainProfile.body.following).toBe(following.body.total);
  });

  it("returns 404 on lists of private or unknown profiles and 400 on invalid pagination", async () => {
    await query("UPDATE users SET is_public = FALSE WHERE id = $1", [main.id]);
    expect((await list(main.username, "followers")).status).toBe(404);
    expect((await list(main.username, "following")).status).toBe(404);
    expect((await list("no_such_player_xyz", "followers")).status).toBe(404);

    await query("UPDATE users SET is_public = TRUE WHERE id = $1", [main.id]);
    expect((await list(main.username, "followers", "page=0")).status).toBe(400);
    expect((await list(main.username, "following", "limit=101")).status).toBe(400);
  });
});
